import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AncientRemnantId,
  BattleState,
  CareerProfile,
  Difficulty,
  GameCommand,
  GameEvent,
  GameMode,
  Locale,
  MissionNode,
  RunState,
  SectorRelicId,
  SquadId,
  ThemeId,
  Vec2i,
} from './core/types';
import {
  applyPostBattlePilotXp,
  awardPostBattleShards,
  buildNextEndlessWaveState,
  buyGridRepair,
  buyMarketRemnant,
  buyMarketWeapon,
  buyMaxGridExpansion,
  clearRunStorage,
  createNewRun,
  equipInventoryWeapon,
  evaluateAchievements,
  generateBattle,
  loadCareerProfile,
  loadRunFromStorage,
  pickPendingRemnant,
  restockMarketRemnants,
  rollEndlessDraftChoices,
  saveCareerProfile,
  saveRunToStorage,
  sellInventoryWeapon,
  sellOwnedRemnant,
  swapSquadMember,
  tradeCurrency,
  unlockCharacterInCareer,
} from './core/run';
import { applyCommand, previewCommand } from './core/resolver';
import {
  canUnitUseWeapon,
  getLegalMoveTiles,
  getLegalWeaponTargets,
  getUnitAt,
} from './core/geometry';
import {
  ACHIEVEMENTS,
  aggregateRemnantEffects,
  SECTOR_THEME_ORDER,
  WEAPONS,
} from './data/content';
import { t } from './data/locales';
import { audioEngine, AudioSettings } from './audio/AudioEngine';
import { useGamepad } from './input/useGamepad';
import { TitleScreen } from './view/TitleScreen';
import { SectorMap } from './view/SectorMap';
import { BoardCanvas, PreviewOverlay } from './view/BoardCanvas';
import { BattleHud } from './view/BattleHud';
import {
  AchievementsModal,
  EndRunModal,
  NewOperationModal,
  PauseModal,
  RelicModal,
  RemnantDraftModal,
  RewardModal,
  SettingsModal,
  UiSettings,
} from './view/Modals';
import { Award } from 'lucide-react';

type AppScreen = 'TITLE' | 'MAP' | 'BATTLE';

const UI_PREFS_KEY = 'salt_and_signal_prefs_v1';

function loadPrefs(): { locale: Locale; ui: UiSettings } {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<{ locale: Locale; ui: UiSettings }>;
      return {
        locale: p.locale === 'th' ? 'th' : 'en',
        ui: {
          animSpeed: p.ui?.animSpeed ?? 1,
          textScale: p.ui?.textScale ?? 1,
          highContrast: Boolean(p.ui?.highContrast),
        },
      };
    }
  } catch {
    // ignore
  }
  return {
    locale: 'en',
    ui: { animSpeed: 1, textScale: 1, highContrast: false },
  };
}

export const App: React.FC = () => {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [locale, setLocale] = useState<Locale>(initialPrefs.locale);
  const [uiSettings, setUiSettings] = useState<UiSettings>(initialPrefs.ui);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => audioEngine.getSettings());

  const [career, setCareer] = useState<CareerProfile>(() => loadCareerProfile());
  const [toastAchievementId, setToastAchievementId] = useState<string | null>(null);
  const [lastRewardMeta, setLastRewardMeta] = useState<{
    shards: number;
    remnants: AncientRemnantId[];
    missionSnapshot: MissionNode | null;
  }>({ shards: 0, remnants: [], missionSnapshot: null });

  const [savedRun, setSavedRun] = useState<RunState | null>(() => loadRunFromStorage());
  const [run, setRun] = useState<RunState | null>(null);
  const [screen, setScreen] = useState<AppScreen>('TITLE');

  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [activeMode, setActiveMode] = useState<'MOVE' | 'WEAPON'>('MOVE');
  const [selectedWeaponIndex, setSelectedWeaponIndex] = useState<number>(0);
  const [hoveredTile, setHoveredTile] = useState<Vec2i | null>(null);
  const [cursorTile, setCursorTile] = useState<Vec2i>({ x: 3, y: 4 });

  const [lastEvents, setLastEvents] = useState<GameEvent[]>([]);
  const [eventVersion, setEventVersion] = useState<number>(0);

  const [paused, setPaused] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [careerOpen, setCareerOpen] = useState(false);
  const [tutorialStep, setTutorialStep] = useState<number | null>(null);

  // Persist UI preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify({ locale, ui: uiSettings }));
    } catch {
      // ignore
    }
    document.documentElement.style.fontSize = `${Math.round(uiSettings.textScale * 16)}px`;
  }, [locale, uiSettings]);

  // Auto-dismiss achievement toast
  useEffect(() => {
    if (!toastAchievementId) return;
    const timer = window.setTimeout(() => setToastAchievementId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastAchievementId]);

  const battle: BattleState | null = run?.activeBattle ?? null;

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    if (screen === 'TITLE') {
      document.body.dataset.state = 'title';
      audioEngine.setMusicMode('calm');
    } else if (run?.status === 'VICTORY' || run?.status === 'DEFEAT') {
      document.body.dataset.state = 'gameover';
      audioEngine.setMusicMode('calm');
    } else if (paused) {
      document.body.dataset.state = 'paused';
    } else if (screen === 'BATTLE') {
      document.body.dataset.state = 'playing';
      audioEngine.setMusicMode(battle?.isBossMission ? 'boss' : 'combat');
    } else {
      document.body.dataset.state = 'map';
      audioEngine.setMusicMode('calm');
    }
  }, [screen, paused, run?.status, battle?.isBossMission]);

  const selectFirstReadyUnit = useCallback((b: BattleState) => {
    const players = Object.values(b.units)
      .filter((u) => u.team === 'PLAYER' && u.hp > 0)
      .sort((a, b2) => a.id - b2.id);
    const ready = players.find((u) => !u.acted) ?? players[0] ?? null;
    if (ready) {
      setSelectedUnitId(ready.id);
      setActiveMode(!ready.moved ? 'MOVE' : 'WEAPON');
      setSelectedWeaponIndex(0);
      setCursorTile({ ...ready.pos });
    } else {
      setSelectedUnitId(null);
    }
  }, []);

  const persistRun = useCallback((nextRun: RunState) => {
    setRun(nextRun);
    setSavedRun(nextRun);
    saveRunToStorage(nextRun);
  }, []);

  const persistCareer = useCallback((nextCareer: CareerProfile) => {
    setCareer(nextCareer);
    saveCareerProfile(nextCareer);
  }, []);

  const syncAchievementsForRun = useCallback(
    (baseCareer: CareerProfile, nextRun: RunState) => {
      const achRes = evaluateAchievements(baseCareer, nextRun, null);
      persistCareer(achRes.career);
      if (achRes.newlyUnlocked.length > 0) {
        setToastAchievementId(achRes.newlyUnlocked[0]);
      }
    },
    [persistCareer]
  );

  const handleUnlockUnit = useCallback((unitId: string) => {
    setCareer((prev) => {
      const res = unlockCharacterInCareer(prev, unitId);
      if (!res.ok) return prev;
      audioEngine.playVictory();
      saveCareerProfile(res.career);
      return res.career;
    });
  }, []);

  const launchNewOperation = useCallback(
    (opts: {
      squadId: SquadId;
      customUnitIds: string[];
      difficulty: Difficulty;
      startThemeId: ThemeId;
      mode: GameMode;
    }) => {
      audioEngine.startBgm();
      audioEngine.playSelect();
      const seed = (Date.now() & 0xfffffff) || 2026;
      const newRun = createNewRun(seed, opts);
      persistRun(newRun);
      setCareer((prev) => {
        const updated = { ...prev, runsStarted: prev.runsStarted + 1 };
        saveCareerProfile(updated);
        return updated;
      });
      setSetupOpen(false);
      setPaused(false);
      setScreen('MAP');
    },
    [persistRun]
  );

  const continueOperation = useCallback(() => {
    const loaded = savedRun ?? loadRunFromStorage();
    if (!loaded) {
      setSetupOpen(true);
      return;
    }
    audioEngine.startBgm();
    audioEngine.playSelect();
    setRun(loaded);
    setPaused(false);
    if (loaded.activeBattle && loaded.status === 'IN_PROGRESS') {
      setScreen('BATTLE');
      selectFirstReadyUnit(loaded.activeBattle);
    } else {
      setScreen('MAP');
    }
  }, [savedRun, selectFirstReadyUnit]);

  const deployMission = useCallback(
    (mission: MissionNode, sourceRun?: RunState) => {
      const baseRun = sourceRun ?? run;
      if (!baseRun) return;
      audioEngine.startBgm();
      audioEngine.playTurnChime();
      const generated = generateBattle(baseRun, mission);
      const nextRun: RunState = {
        ...baseRun,
        activeThemeId: mission.themeId,
        activeSectorIndex: mission.sectorIndex,
        activeBattle: generated,
        pendingRewardMissionId: null,
        pendingBonusEarned: false,
      };
      persistRun(nextRun);
      setPaused(false);
      setScreen('BATTLE');
      setLastEvents([]);
      setEventVersion(0);
      selectFirstReadyUnit(generated);
      if (baseRun.missionsCompleted === 0 && baseRun.mode !== 'ENDLESS') {
        setTutorialStep(1);
      } else {
        setTutorialStep(null);
      }
    },
    [run, persistRun, selectFirstReadyUnit]
  );

  // Support ?autostart=1&mode=campaign|endless&theme=salt_signal|kiln_flood|railbreaker&squad=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const rawTheme = params.get('theme') as ThemeId | null;
      const rawSquad = params.get('squad') as SquadId | null;
      const rawMode = params.get('mode');
      const mode: GameMode = rawMode === 'endless' ? 'ENDLESS' : 'CAMPAIGN';
      const themeId: ThemeId =
        rawTheme === 'kiln_flood' || rawTheme === 'railbreaker' ? rawTheme : 'salt_signal';
      const squadId: SquadId =
        rawSquad === 'kiln_wardens' || rawSquad === 'rail_breakers'
          ? rawSquad
          : themeId === 'kiln_flood'
          ? 'kiln_wardens'
          : themeId === 'railbreaker'
          ? 'rail_breakers'
          : 'salt_salvage';
      const fresh = createNewRun(202612, {
        squadId,
        difficulty: 'NORMAL',
        startThemeId: themeId,
        mode,
      });
      const targetMission = fresh.missions.find((m) => m.themeId === themeId) ?? fresh.missions[0];
      const generated = generateBattle(fresh, targetMission);
      fresh.activeBattle = generated;
      setRun(fresh);
      setSavedRun(fresh);
      setScreen('BATTLE');
      selectFirstReadyUnit(generated);
      setTutorialStep(null);
    }
  }, [selectFirstReadyUnit]);

  const triggerAudioForEvents = useCallback((events: GameEvent[]) => {
    let playedBump = false;
    let playedKill = false;
    let playedSplash = false;
    let playedStructure = false;

    for (const ev of events) {
      if (ev.type === 'MOVED') audioEngine.playMove();
      else if (ev.type === 'SWAPPED') audioEngine.playSwap();
      else if (ev.type === 'UNDO_APPLIED' || ev.type === 'TURN_RESET') audioEngine.playUndo();
      else if (ev.type === 'REPAIRED') audioEngine.playRepair();
      else if (ev.type === 'REMNANT_COLLECTED') audioEngine.playVictory();
      else if (ev.type === 'WEAPON_FIRED') {
        if (ev.delivery === 'ARTILLERY') audioEngine.playMortar();
        else if (ev.delivery === 'LINE') audioEngine.playHarpoon();
        else audioEngine.playRam();
      } else if (ev.type === 'COLLIDED' && !playedBump) {
        playedBump = true;
        audioEngine.playBump();
      } else if (ev.type === 'STRUCTURE_DAMAGED' && !ev.blockedByShield && !playedStructure) {
        playedStructure = true;
        audioEngine.playStructureHit();
      } else if (ev.type === 'UNIT_DIED') {
        if ((ev.reason === 'WATER' || ev.reason === 'CHASM') && !playedSplash) {
          playedSplash = true;
          audioEngine.playSplash();
        } else if (!playedKill) {
          playedKill = true;
          audioEngine.playKill();
        }
      } else if (ev.type === 'PHASE_CHANGED' && ev.phase === 'PLAYER_TURN') {
        audioEngine.playTurnChime();
      } else if (ev.type === 'BATTLE_ENDED') {
        if (ev.outcome === 'BATTLE_WON') audioEngine.playVictory();
        else audioEngine.playDefeat();
      }
    }
  }, []);

  const dispatchBattleCommand = useCallback(
    (cmd: GameCommand) => {
      if (!run || !run.activeBattle || paused) return;
      const result = applyCommand(run.activeBattle, cmd);
      if (!result.ok) return;

      triggerAudioForEvents(result.events);
      setLastEvents(result.events);
      setEventVersion((v) => v + 1);

      const nextBattle = result.state;
      let nextRun: RunState = {
        ...run,
        integrity: nextBattle.integrity,
        maxIntegrity: Math.max(run.maxIntegrity, nextBattle.maxIntegrity),
        resetsUsedTotal: run.resetsUsedTotal + (cmd.type === 'RESET_TURN' ? 1 : 0),
        activeBattle: nextBattle,
      };

      if (nextBattle.phase === 'BATTLE_WON') {
        const mission = nextRun.missions.find((m) => m.id === nextBattle.missionId) ?? null;
        const bonusEarned = nextBattle.bonusObjective.completed && !nextBattle.bonusObjective.failed;
        const updatedSquad = applyPostBattlePilotXp(nextRun.squad, nextBattle, nextRun.mode);

        // Unlimited stacking: append newly collected remnants without stripping duplicates
        const mergedRemnants: AncientRemnantId[] = [
          ...(nextRun.ancientRemnants ?? []),
          ...(nextBattle.collectedRemnants ?? []),
        ];
        const remAgg = aggregateRemnantEffects(mergedRemnants);
        const coreBonus =
          (bonusEarned ? nextBattle.bonusObjective.rewardCores : 0) + remAgg.bonusCoresOnWin;

        if (nextRun.mode === 'ENDLESS') {
          const clearedWave = nextRun.endlessWave ?? 1;
          const nextWave = clearedWave + 1;
          const draftChoices = rollEndlessDraftChoices(
            { ...nextRun, ancientRemnants: mergedRemnants, endlessWave: clearedWave },
            Boolean(mission?.isBoss)
          );
          const nextWaveState = buildNextEndlessWaveState(nextRun, nextWave, mergedRemnants);

          nextRun = {
            ...nextRun,
            squad: updatedSquad,
            missions: nextWaveState.missions,
            marketRemnants: nextWaveState.marketRemnants,
            marketRerollCost: 1,
            endlessWave: nextWave,
            missionsCompleted: nextRun.missionsCompleted + 1,
            corePower: nextRun.corePower + coreBonus,
            integrity: mission?.isBoss
              ? Math.min(nextRun.maxIntegrity, nextRun.integrity + 2)
              : nextRun.integrity,
            ancientRemnants: mergedRemnants,
            bonusObjectivesCompleted: nextRun.bonusObjectivesCompleted + (bonusEarned ? 1 : 0),
            totalEnemiesKilled: nextRun.totalEnemiesKilled + nextBattle.enemiesKilled,
            totalEnvKills: nextRun.totalEnvKills + nextBattle.envKills,
            activeBattle: null,
            pendingRewardMissionId: mission ? mission.id : null,
            pendingBonusEarned: bonusEarned,
            pendingRelicSelection: false,
            pendingRemnantChoices: draftChoices,
            status: 'IN_PROGRESS',
          };
          persistRun(nextRun);

          setCareer((prev) => {
            const shardRes = awardPostBattleShards(
              prev,
              nextBattle,
              Boolean(mission?.isBoss),
              bonusEarned
            );
            setLastRewardMeta({
              shards: shardRes.earnedShards,
              remnants: [...(nextBattle.collectedRemnants ?? [])],
              missionSnapshot: mission,
            });
            const achRes = evaluateAchievements(shardRes.career, nextRun, nextBattle);
            saveCareerProfile(achRes.career);
            if (achRes.newlyUnlocked.length > 0) {
              setToastAchievementId(achRes.newlyUnlocked[0]);
            }
            return achRes.career;
          });

          setScreen('MAP');
          return;
        }

        // Standard 3-Sector Campaign Victory Flow
        const updatedMissions = nextRun.missions.map((m) =>
          m.id === nextBattle.missionId ? { ...m, completed: true, bonusClaimed: bonusEarned } : m
        );
        const bossesBeaten = updatedMissions.filter((m) => m.isBoss && m.completed).length;
        const campaignWon = bossesBeaten >= 3;

        let nextThemeId = nextRun.activeThemeId;
        let nextSectorIndex = nextRun.activeSectorIndex;
        if (mission?.isBoss && !campaignWon) {
          for (let i = 0; i < SECTOR_THEME_ORDER.length; i++) {
            const tid = SECTOR_THEME_ORDER[i];
            const bossCleared = updatedMissions.some(
              (m) => m.themeId === tid && m.isBoss && m.completed
            );
            if (!bossCleared) {
              nextThemeId = tid;
              nextSectorIndex = i;
              break;
            }
          }
        }

        nextRun = {
          ...nextRun,
          squad: updatedSquad,
          missions: updatedMissions,
          missionsCompleted: updatedMissions.filter((m) => m.completed).length,
          sectorsCleared: bossesBeaten,
          corePower: nextRun.corePower + coreBonus,
          integrity: mission?.isBoss
            ? Math.min(nextRun.maxIntegrity, nextRun.integrity + 2)
            : nextRun.integrity,
          ancientRemnants: mergedRemnants,
          bonusObjectivesCompleted: nextRun.bonusObjectivesCompleted + (bonusEarned ? 1 : 0),
          totalEnemiesKilled: nextRun.totalEnemiesKilled + nextBattle.enemiesKilled,
          totalEnvKills: nextRun.totalEnvKills + nextBattle.envKills,
          activeThemeId: nextThemeId,
          activeSectorIndex: nextSectorIndex,
          activeBattle: null,
          pendingRewardMissionId: mission && !mission.isBoss ? mission.id : null,
          pendingBonusEarned: bonusEarned,
          pendingRelicSelection: Boolean(mission?.isBoss && !campaignWon),
          status: campaignWon ? 'VICTORY' : 'IN_PROGRESS',
        };
        persistRun(nextRun);

        setCareer((prev) => {
          const shardRes = awardPostBattleShards(
            prev,
            nextBattle,
            Boolean(mission?.isBoss),
            bonusEarned
          );
          setLastRewardMeta({
            shards: shardRes.earnedShards,
            remnants: [...(nextBattle.collectedRemnants ?? [])],
            missionSnapshot: mission,
          });
          const achRes = evaluateAchievements(shardRes.career, nextRun, nextBattle);
          saveCareerProfile(achRes.career);
          if (achRes.newlyUnlocked.length > 0) {
            setToastAchievementId(achRes.newlyUnlocked[0]);
          }
          return achRes.career;
        });

        if (!campaignWon) {
          setScreen('MAP');
        }
        return;
      }

      if (nextBattle.phase === 'BATTLE_LOST') {
        nextRun = {
          ...nextRun,
          integrity: 0,
          totalEnemiesKilled: nextRun.totalEnemiesKilled + nextBattle.enemiesKilled,
          totalEnvKills: nextRun.totalEnvKills + nextBattle.envKills,
          status: 'DEFEAT',
        };
        persistRun(nextRun);
        setCareer((prev) => {
          const res = evaluateAchievements(prev, nextRun, nextBattle);
          saveCareerProfile(res.career);
          return res.career;
        });
        return;
      }

      persistRun(nextRun);

      if (cmd.type === 'MOVE') {
        const u = nextBattle.units[cmd.unitId];
        if (u && u.hp > 0 && canUnitUseWeapon(nextBattle, u)) {
          setActiveMode('WEAPON');
        }
      } else if (cmd.type === 'USE_WEAPON' || cmd.type === 'REPAIR') {
        selectFirstReadyUnit(nextBattle);
      } else if (cmd.type === 'END_TURN' || cmd.type === 'RESET_TURN') {
        selectFirstReadyUnit(nextBattle);
      } else if (cmd.type === 'UNDO_MOVE') {
        setActiveMode('MOVE');
      }
    },
    [run, paused, triggerAudioForEvents, persistRun, selectFirstReadyUnit]
  );

  const legalTiles = useMemo<Vec2i[]>(() => {
    if (!battle || battle.phase !== 'PLAYER_TURN' || selectedUnitId === null) return [];
    if (activeMode === 'MOVE') {
      return getLegalMoveTiles(battle, selectedUnitId);
    }
    return getLegalWeaponTargets(battle, selectedUnitId, selectedWeaponIndex);
  }, [battle, selectedUnitId, activeMode, selectedWeaponIndex]);

  const preview = useMemo<PreviewOverlay | null>(() => {
    if (!battle || battle.phase !== 'PLAYER_TURN' || selectedUnitId === null || activeMode !== 'WEAPON') {
      return null;
    }
    const focusTile = hoveredTile ?? cursorTile;
    if (!focusTile) return null;
    const isLegal = legalTiles.some((p) => p.x === focusTile.x && p.y === focusTile.y);
    if (!isLegal) return null;

    const unit = battle.units[selectedUnitId];
    const slot = unit?.weapons[selectedWeaponIndex];
    const wpn = slot ? WEAPONS[slot.weaponId] : null;
    if (!wpn) return null;

    const res = previewCommand(battle, {
      type: 'USE_WEAPON',
      unitId: selectedUnitId,
      weaponIndex: selectedWeaponIndex,
      target: focusTile,
    });
    if (!res.ok) return null;
    return {
      afterState: res.state,
      events: res.events,
      targetTile: focusTile,
      weaponDelivery: wpn.delivery,
    };
  }, [battle, selectedUnitId, activeMode, selectedWeaponIndex, hoveredTile, cursorTile, legalTiles]);

  const handleTileClick = useCallback(
    (pos: Vec2i) => {
      if (!battle || battle.phase !== 'PLAYER_TURN' || paused) return;
      setCursorTile(pos);

      const isLegal = legalTiles.some((p) => p.x === pos.x && p.y === pos.y);
      if (isLegal && selectedUnitId !== null) {
        if (activeMode === 'MOVE') {
          dispatchBattleCommand({ type: 'MOVE', unitId: selectedUnitId, to: pos });
          return;
        } else {
          dispatchBattleCommand({
            type: 'USE_WEAPON',
            unitId: selectedUnitId,
            weaponIndex: selectedWeaponIndex,
            target: pos,
          });
          return;
        }
      }

      const clickedUnit = getUnitAt(battle, pos);
      if (clickedUnit && clickedUnit.team === 'PLAYER' && clickedUnit.hp > 0) {
        audioEngine.playSelect();
        setSelectedUnitId(clickedUnit.id);
        setActiveMode(!clickedUnit.moved && !clickedUnit.acted ? 'MOVE' : 'WEAPON');
        setSelectedWeaponIndex(0);
      }
    },
    [battle, paused, legalTiles, selectedUnitId, activeMode, selectedWeaponIndex, dispatchBattleCommand]
  );

  const handleRightClick = useCallback(() => {
    if (activeMode === 'WEAPON' && battle && selectedUnitId !== null) {
      const u = battle.units[selectedUnitId];
      if (u && !u.moved && !u.acted) {
        setActiveMode('MOVE');
        return;
      }
    }
    if (battle && battle.undoMoveStack.length > 0) {
      dispatchBattleCommand({ type: 'UNDO_MOVE' });
    }
  }, [activeMode, battle, selectedUnitId, dispatchBattleCommand]);

  const cycleUnit = useCallback(
    (dir: 1 | -1) => {
      if (!battle) return;
      const players = Object.values(battle.units)
        .filter((u) => u.team === 'PLAYER' && u.hp > 0)
        .sort((a, b) => a.id - b.id);
      if (players.length === 0) return;
      const curIdx = players.findIndex((u) => u.id === selectedUnitId);
      const nextIdx = (curIdx + dir + players.length) % players.length;
      const u = players[nextIdx];
      audioEngine.playSelect();
      setSelectedUnitId(u.id);
      setActiveMode(!u.moved && !u.acted ? 'MOVE' : 'WEAPON');
      setSelectedWeaponIndex(0);
      setCursorTile({ ...u.pos });
    },
    [battle, selectedUnitId]
  );

  // Unified Keyboard Listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen) {
        if (e.key === 'Escape') setSettingsOpen(false);
        return;
      }
      if (setupOpen) {
        if (e.key === 'Escape') setSetupOpen(false);
        return;
      }
      if (careerOpen) {
        if (e.key === 'Escape') setCareerOpen(false);
        return;
      }

      if (screen === 'TITLE') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (savedRun && savedRun.status === 'IN_PROGRESS') continueOperation();
          else setSetupOpen(true);
        }
        return;
      }

      if (screen !== 'BATTLE' || !battle) return;

      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setPaused((p) => !p);
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        audioEngine.toggleMute();
        setAudioSettings(audioEngine.getSettings());
        return;
      }

      if (paused || run?.status !== 'IN_PROGRESS') return;

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        setHoveredTile(null);
        setCursorTile((c) => ({ x: c.x, y: Math.max(0, c.y - 1) }));
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setHoveredTile(null);
        setCursorTile((c) => ({ x: c.x, y: Math.min(7, c.y + 1) }));
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        setHoveredTile(null);
        setCursorTile((c) => ({ x: Math.max(0, c.x - 1), y: c.y }));
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setHoveredTile(null);
        setCursorTile((c) => ({ x: Math.min(7, c.x + 1), y: c.y }));
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleTileClick(cursorTile);
      } else if (e.key === '1' || e.key === '2' || e.key === '3') {
        const players = Object.values(battle.units)
          .filter((u) => u.team === 'PLAYER' && u.hp > 0)
          .sort((a, b) => a.id - b.id);
        const pick = players[Number(e.key) - 1];
        if (pick) {
          audioEngine.playSelect();
          setSelectedUnitId(pick.id);
          setActiveMode(!pick.moved && !pick.acted ? 'MOVE' : 'WEAPON');
          setSelectedWeaponIndex(0);
          setCursorTile({ ...pick.pos });
        }
      } else if (e.key === 'q' || e.key === 'Q') {
        setActiveMode('WEAPON');
        setSelectedWeaponIndex(0);
      } else if (e.key === 'e' || e.key === 'E') {
        setActiveMode('WEAPON');
        setSelectedWeaponIndex(1);
      } else if (e.key === 'z' || e.key === 'Z') {
        dispatchBattleCommand({ type: 'UNDO_MOVE' });
      } else if (e.key === 'r' || e.key === 'R') {
        dispatchBattleCommand({ type: 'RESET_TURN' });
      } else if (e.key === 't' || e.key === 'T') {
        dispatchBattleCommand({ type: 'END_TURN' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    settingsOpen,
    setupOpen,
    careerOpen,
    screen,
    savedRun,
    battle,
    paused,
    run?.status,
    cursorTile,
    continueOperation,
    handleTileClick,
    dispatchBattleCommand,
  ]);

  // Full Controller (Gamepad API) integration
  const { connected: gamepadConnected } = useGamepad({
    enabled:
      screen === 'BATTLE' &&
      !paused &&
      !settingsOpen &&
      !setupOpen &&
      !careerOpen &&
      run?.status === 'IN_PROGRESS',
    onMoveCursor: (dx, dy) => {
      setHoveredTile(null);
      setCursorTile((c) => ({
        x: Math.max(0, Math.min(7, c.x + dx)),
        y: Math.max(0, Math.min(7, c.y + dy)),
      }));
      audioEngine.playHover();
    },
    onConfirm: () => handleTileClick(cursorTile),
    onCancel: handleRightClick,
    onCycleUnit: cycleUnit,
    onCycleWeapon: () => {
      setActiveMode('WEAPON');
      setSelectedWeaponIndex((w) => (w === 0 ? 1 : 0));
      audioEngine.playSelect();
    },
    onEndTurn: () => dispatchBattleCommand({ type: 'END_TURN' }),
    onPause: () => setPaused((p) => !p),
  });

  // Squad Core Upgrades (DMG, PUSH, HP, MOVE — supports slot 0 & slot 1, uncapped in Endless)
  const handleUpgradeUnit = (
    unitIdx: number,
    kind: 'DMG' | 'PUSH' | 'HP' | 'MOVE',
    weaponSlotIdx = 0
  ) => {
    if (!run || run.corePower < 1) return;
    const squad = run.squad.map((sq, i) => {
      if (i !== unitIdx) return sq;
      if (kind === 'HP') return { ...sq, maxHp: sq.maxHp + 1 };
      if (kind === 'MOVE') return { ...sq, moveRange: sq.moveRange + 1 };
      const weapons = sq.weapons.map((w, wi) => {
        if (wi !== weaponSlotIdx) return w;
        const def = WEAPONS[w.weaponId];
        if (!def) return w;
        if (kind === 'DMG') {
          return { ...w, upgradedDmg: w.upgradedDmg + (def.upgradeDmgBonus || 1) };
        }
        return {
          ...w,
          upgradedPush: w.upgradedPush + (def.pushDistance < 0 ? -1 : 1),
        };
      });
      return { ...sq, weapons };
    });
    audioEngine.playRepair();
    persistRun({ ...run, corePower: run.corePower - 1, squad });
  };

  // Mid-run Squad Swap
  const handleSwapSquadMember = (slotIdx: number, newUnitDefId: string) => {
    if (!run) return;
    const next = swapSquadMember(run, slotIdx, newUnitDefId);
    audioEngine.playSwap();
    persistRun(next);
  };

  // Trade Market handlers
  const handleBuyWeapon = (weaponId: string) => {
    if (!run) return;
    const cost = WEAPONS[weaponId]?.shopCost ?? 2;
    const res = buyMarketWeapon(run, weaponId, cost);
    if (!res.ok) return;
    audioEngine.playRepair();
    persistRun(res.run);
  };

  const handleEquipInventoryWeapon = (invIndex: number, unitIdx: number, slotIdx: number) => {
    if (!run) return;
    const next = equipInventoryWeapon(run, invIndex, unitIdx, slotIdx);
    audioEngine.playSelect();
    persistRun(next);
  };

  const handleSellInventoryWeapon = (invIndex: number) => {
    if (!run) return;
    const res = sellInventoryWeapon(run, career, invIndex);
    if (!res.ok) return;
    audioEngine.playSelect();
    persistRun(res.run);
    persistCareer(res.career);
  };

  const handleBuyRemnant = (remnantId: AncientRemnantId) => {
    if (!run) return;
    const res = buyMarketRemnant(run, career, remnantId);
    if (!res.ok) return;
    audioEngine.playVictory();
    persistRun(res.run);
    syncAchievementsForRun(res.career, res.run);
  };

  const handleSellRemnant = (remnantId: AncientRemnantId) => {
    if (!run) return;
    const res = sellOwnedRemnant(run, career, remnantId);
    if (!res.ok) return;
    audioEngine.playSelect();
    persistRun(res.run);
    persistCareer(res.career);
  };

  const handleRestockMarket = () => {
    if (!run) return;
    const res = restockMarketRemnants(run);
    if (!res.ok) return;
    audioEngine.playSelect();
    persistRun(res.run);
  };

  const handleBuyGridRepair = () => {
    if (!run) return;
    const res = buyGridRepair(run);
    if (!res.ok) return;
    audioEngine.playRepair();
    persistRun(res.run);
  };

  const handleBuyMaxGrid = () => {
    if (!run) return;
    const res = buyMaxGridExpansion(run);
    if (!res.ok) return;
    audioEngine.playVictory();
    persistRun(res.run);
  };

  const handleTradeCurrency = (dir: 'CORE_TO_SHARDS' | 'SHARDS_TO_CORE') => {
    if (!run) return;
    const res = tradeCurrency(run, career, dir);
    if (!res.ok) return;
    audioEngine.playSelect();
    persistRun(res.run);
    persistCareer(res.career);
  };

  const handlePickPendingRemnant = (choice: AncientRemnantId | 'SKIP_FOR_CORES') => {
    if (!run) return;
    const res = pickPendingRemnant(run, career, choice);
    if (!res.ok) return;
    audioEngine.playVictory();
    persistRun(res.run);
    syncAchievementsForRun(res.career, res.run);
  };

  const pendingRewardMission = useMemo(() => {
    if (!run || !run.pendingRewardMissionId) return null;
    const direct = run.missions.find((m) => m.id === run.pendingRewardMissionId);
    if (direct) return direct;
    if (lastRewardMeta.missionSnapshot?.id === run.pendingRewardMissionId) {
      return lastRewardMeta.missionSnapshot;
    }
    // Safe fallback if page reloaded during an Endless wave reward transition
    if (run.mode === 'ENDLESS') {
      return {
        id: run.pendingRewardMissionId,
        sectorIndex: 0,
        themeId: run.activeThemeId,
        nameKey: 'ENDLESS_TITLE',
        descKey: 'MODE_ENDLESS_DESC',
        rewardCores: 2 + Math.floor((run.endlessWave ?? 1) / 4),
        rewardIntegrity: 1,
        rewardWeaponId: 'thermal_lance',
        isBoss: false,
        seedOffset: 1,
        mapX: 50,
        mapY: 50,
        completed: true,
        bonusClaimed: run.pendingBonusEarned,
      } satisfies MissionNode;
    }
    return null;
  }, [run, lastRewardMeta.missionSnapshot]);

  // Claim Post-Battle Reward
  const handleClaimReward = (choice: 'CORES' | 'INTEGRITY' | 'WEAPON') => {
    if (!run || !pendingRewardMission) return;
    const nextRun: RunState = {
      ...run,
      pendingRewardMissionId: null,
      pendingBonusEarned: false,
    };
    if (choice === 'CORES') {
      nextRun.corePower += pendingRewardMission.rewardCores;
    } else if (choice === 'INTEGRITY') {
      nextRun.integrity = Math.min(
        nextRun.maxIntegrity,
        nextRun.integrity + pendingRewardMission.rewardIntegrity + 1
      );
    } else if (choice === 'WEAPON') {
      nextRun.inventoryWeapons = [
        ...(nextRun.inventoryWeapons ?? []),
        pendingRewardMission.rewardWeaponId,
      ];
    }
    audioEngine.playSelect();
    persistRun(nextRun);
  };

  // Claim Sector Boss Command Relic
  const handlePickRelic = (relicId: SectorRelicId) => {
    if (!run) return;
    const relics = run.sectorRelics.includes(relicId)
      ? run.sectorRelics
      : [...run.sectorRelics, relicId];
    audioEngine.playVictory();
    persistRun({
      ...run,
      sectorRelics: relics,
      pendingRelicSelection: false,
    });
  };

  const handleSelectTheme = (themeId: ThemeId) => {
    if (!run) return;
    audioEngine.playSelect();
    const sectorIndex = SECTOR_THEME_ORDER.indexOf(themeId);
    persistRun({
      ...run,
      activeThemeId: themeId,
      activeSectorIndex: sectorIndex >= 0 ? sectorIndex : 0,
    });
  };

  const activeMission = useMemo(() => {
    if (!run || !battle) return null;
    return run.missions.find((m) => m.id === battle.missionId) ?? null;
  }, [run, battle]);

  const toastAch = toastAchievementId
    ? ACHIEVEMENTS.find((a) => a.id === toastAchievementId)
    : null;

  const showRemnantDraft =
    !pendingRewardMission &&
    run &&
    run.status === 'IN_PROGRESS' &&
    (run.pendingRemnantChoices?.length ?? 0) > 0;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#07111e]">
      {screen === 'TITLE' && (
        <TitleScreen
          locale={locale}
          hasSave={Boolean(savedRun && savedRun.status === 'IN_PROGRESS')}
          unlockedMedals={career.unlockedAchievements.length}
          totalMedals={ACHIEVEMENTS.length}
          onStartNew={() => setSetupOpen(true)}
          onContinue={continueOperation}
          onOpenCareer={() => setCareerOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleLocale={() => setLocale((l) => (l === 'en' ? 'th' : 'en'))}
        />
      )}

      {screen === 'MAP' && run && (
        <SectorMap
          run={run}
          career={career}
          locale={locale}
          onSelectMission={(m) => deployMission(m)}
          onUpgradeUnit={handleUpgradeUnit}
          onSwapSquadMember={handleSwapSquadMember}
          onUnlockUnit={handleUnlockUnit}
          onBuyWeapon={handleBuyWeapon}
          onEquipInventoryWeapon={handleEquipInventoryWeapon}
          onSellInventoryWeapon={handleSellInventoryWeapon}
          onBuyRemnant={handleBuyRemnant}
          onSellRemnant={handleSellRemnant}
          onRestockMarket={handleRestockMarket}
          onBuyGridRepair={handleBuyGridRepair}
          onBuyMaxGrid={handleBuyMaxGrid}
          onTradeCurrency={handleTradeCurrency}
          onSelectTheme={handleSelectTheme}
          onOpenCareer={() => setCareerOpen(true)}
          onBackToTitle={() => setScreen('TITLE')}
        />
      )}

      {screen === 'BATTLE' && run && battle && (
        <div className="relative w-full h-full">
          <BoardCanvas
            state={battle}
            locale={locale}
            selectedUnitId={selectedUnitId}
            activeMode={activeMode}
            legalTiles={legalTiles}
            hoveredTile={hoveredTile}
            cursorTile={cursorTile}
            preview={preview}
            lastEvents={lastEvents}
            eventVersion={eventVersion}
            animSpeed={uiSettings.animSpeed}
            highContrast={uiSettings.highContrast}
            onTileHover={setHoveredTile}
            onTileClick={handleTileClick}
            onRightClick={handleRightClick}
          />

          <BattleHud
            state={battle}
            missionNameKey={activeMission?.nameKey ?? 'MISSION_SALT_1_NAME'}
            locale={locale}
            selectedUnitId={selectedUnitId}
            activeMode={activeMode}
            selectedWeaponIndex={selectedWeaponIndex}
            hoveredTile={hoveredTile ?? cursorTile}
            muted={audioSettings.muted}
            gamepadConnected={gamepadConnected}
            tutorialStep={tutorialStep}
            onSelectUnit={(uid) => {
              audioEngine.playSelect();
              setSelectedUnitId(uid);
              const u = battle.units[uid];
              setActiveMode(u && !u.moved && !u.acted ? 'MOVE' : 'WEAPON');
              setSelectedWeaponIndex(0);
              if (u) setCursorTile({ ...u.pos });
            }}
            onSelectMoveMode={() => {
              audioEngine.playSelect();
              setActiveMode('MOVE');
            }}
            onSelectWeapon={(wIdx) => {
              audioEngine.playSelect();
              setActiveMode('WEAPON');
              setSelectedWeaponIndex(wIdx);
            }}
            onRepair={() => {
              if (selectedUnitId !== null) {
                dispatchBattleCommand({ type: 'REPAIR', unitId: selectedUnitId });
              }
            }}
            onUndoMove={() => dispatchBattleCommand({ type: 'UNDO_MOVE' })}
            onResetTurn={() => dispatchBattleCommand({ type: 'RESET_TURN' })}
            onEndTurn={() => dispatchBattleCommand({ type: 'END_TURN' })}
            onToggleMute={() => {
              audioEngine.toggleMute();
              setAudioSettings(audioEngine.getSettings());
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onPause={() => setPaused(true)}
            onToggleLocale={() => setLocale((l) => (l === 'en' ? 'th' : 'en'))}
            onAdvanceTutorial={() =>
              setTutorialStep((s) => (s === null ? null : s < 3 ? s + 1 : null))
            }
          />
        </div>
      )}

      {/* Achievement Unlock Toast Banner */}
      {toastAch && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 bg-[#0a1c2e] border border-[#fbbf24] px-4 py-2.5 shadow-2xl">
          <Award className="w-5 h-5 text-[#fbbf24] shrink-0" />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#fbbf24]">
              {t(locale, 'ACH_UNLOCKED_TOAST')}
            </div>
            <div className="text-xs font-bold text-white">{t(locale, toastAch.nameKey)}</div>
          </div>
        </div>
      )}

      {/* New Operation Setup Modal */}
      {setupOpen && (
        <NewOperationModal
          locale={locale}
          career={career}
          onUnlockUnit={handleUnlockUnit}
          onLaunch={launchNewOperation}
          onClose={() => setSetupOpen(false)}
        />
      )}

      {/* Career, Codex & Achievements Modal */}
      {careerOpen && (
        <AchievementsModal
          locale={locale}
          career={career}
          onClose={() => setCareerOpen(false)}
        />
      )}

      {/* Pause Modal */}
      {paused && screen === 'BATTLE' && activeMission && (
        <PauseModal
          locale={locale}
          onResume={() => setPaused(false)}
          onRestartBattle={() => deployMission(activeMission)}
          onReturnMap={() => {
            setPaused(false);
            setScreen('MAP');
          }}
          onReturnTitle={() => {
            setPaused(false);
            setScreen('TITLE');
          }}
        />
      )}

      {/* Post-Battle Reward Modal */}
      {pendingRewardMission && run && run.status === 'IN_PROGRESS' && (
        <RewardModal
          locale={locale}
          mission={pendingRewardMission}
          run={run}
          earnedShards={lastRewardMeta.shards}
          collectedRemnants={lastRewardMeta.remnants}
          onClaim={handleClaimReward}
        />
      )}

      {/* Post-Wave Endless Ancient Remnant Draft Modal */}
      {showRemnantDraft && run && (
        <RemnantDraftModal
          locale={locale}
          choices={run.pendingRemnantChoices ?? []}
          wave={Math.max(1, (run.endlessWave ?? 2) - 1)}
          ownedCount={run.ancientRemnants.length}
          onPick={handlePickPendingRemnant}
        />
      )}

      {/* Post-Sector Boss Relic Choice Modal */}
      {run && run.pendingRelicSelection && run.status === 'IN_PROGRESS' && (
        <RelicModal
          locale={locale}
          ownedRelics={run.sectorRelics}
          onPickRelic={handlePickRelic}
        />
      )}

      {/* Run Victory / Defeat Modal */}
      {run && (run.status === 'VICTORY' || run.status === 'DEFEAT') && (
        <EndRunModal
          locale={locale}
          outcome={run.status}
          run={run}
          onPlayAgain={() => {
            clearRunStorage();
            setSetupOpen(true);
          }}
          onToTitle={() => {
            clearRunStorage();
            setSavedRun(null);
            setRun(null);
            setScreen('TITLE');
          }}
        />
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          locale={locale}
          uiSettings={uiSettings}
          audioSettings={audioSettings}
          onChangeLocale={setLocale}
          onUpdateUi={(patch) => setUiSettings((prev) => ({ ...prev, ...patch }))}
          onUpdateAudio={(patch) => {
            audioEngine.updateSettings(patch);
            setAudioSettings(audioEngine.getSettings());
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  );
};

export default App;
