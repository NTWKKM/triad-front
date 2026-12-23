import './style.css';
import { sound } from './game/audio.js';
import {
  castHeroSkill,
  checkPostActionOutcome,
  claimRewardAndAdvance,
  createNewRun,
  executeSingleEnemyIntent,
  getReachableTiles,
  getUnitAt,
  moveHero,
  previewSkill,
  resetCurrentTurn,
  startNextPlayerTurn,
  undoLastStep,
} from './game/engine.js';
import { DioramaRenderer } from './game/renderer.js';
import { spriteAtlas } from './game/sprites.js';
import { GameUI } from './game/ui.js';
import type { ActionEvent, BattleState, HeroClassId, PreviewSummary, RelicId, SelectedActionMode } from './game/types.js';

const mount = document.getElementById('canvas-mount')!;
const uiRoot = document.getElementById('ui-root')!;

const renderer = new DioramaRenderer(mount);
let lastPreview: PreviewSummary | null = null;
let prevPhaseBeforePause: BattleState['phase'] = 'playing';

const autoStart = new URLSearchParams(window.location.search).get('autostart') === '1';
let state: BattleState = createNewRun(['vanguard', 'warden', 'sapper'], autoStart ? 'playing' : 'title');
function getPhase(): BattleState['phase'] {
  return state.phase;
}

function playEventAudio(events: ActionEvent[]): void {
  if (events.some((e) => e.type === 'fall_ko')) sound.fallKo();
  else if (events.some((e) => e.type === 'slam')) sound.slam();
  else if (events.some((e) => e.type === 'explode')) sound.fire();
  else if (events.some((e) => e.type === 'conduct' || e.type === 'swap')) sound.shock();
  else if (events.some((e) => e.type === 'heal')) sound.heal();
  else if (events.some((e) => e.type === 'shield')) sound.shield();
  else if (events.some((e) => e.type === 'attack')) sound.attack();
  else if (events.some((e) => e.type === 'move')) sound.step();
}

function updatePreview(): void {
  lastPreview = null;
  if (state.phase !== 'playing' || state.isEnemyActing || !state.hoverPos) return;
  if (state.actionMode === 'move') return;
  const hero = state.units.find((u) => u.id === state.selectedUnitId && u.team === 'player' && u.hp > 0);
  if (!hero || hero.acted) return;
  const skillIdx: 0 | 1 = state.actionMode === 'skill0' ? 0 : 1;
  const p = previewSkill(state, hero.id, skillIdx, state.hoverPos);
  if (p.valid) lastPreview = p;
}

function syncUi(): void {
  updatePreview();
  ui.sync(state, lastPreview);
}

function selectNextReadyHero(): void {
  const ready = state.units.find((u) => u.team === 'player' && u.hp > 0 && !u.acted);
  if (ready) {
    state.selectedUnitId = ready.id;
    state.actionMode = ready.moved ? 'skill0' : 'move';
  }
}

function startRun(squad: [HeroClassId, HeroClassId, HeroClassId]): void {
  sound.unlock();
  sound.select();
  state = createNewRun(squad, 'playing');
  state.bannerText = null;
  ui.showToast(`Isle 1 · ${state.sectorName}`);
  syncUi();
}

function runEnemyTurnSequence(): void {
  if (state.phase !== 'playing' || state.isEnemyActing) return;
  state.isEnemyActing = true;
  sound.endTurn();
  syncUi();

  const enemyIds = state.units.filter((u) => u.team === 'enemy' && u.hp > 0 && u.intent).map((u) => u.id);
  let idx = 0;

  const stepNext = () => {
    if (state.phase !== 'playing') {
      state.isEnemyActing = false;
      syncUi();
      return;
    }
    if (idx < enemyIds.length) {
      const eid = enemyIds[idx++]!;
      const events = executeSingleEnemyIntent(state, eid);
      if (events.length > 0) {
        renderer.addEventsFeedback(events, state);
        playEventAudio(events);
      }
      if (checkPostActionOutcome(state)) {
        state.isEnemyActing = false;
        const p = getPhase();
        if (p === 'victory') sound.victory();
        else if (p === 'defeat') sound.defeat();
        syncUi();
        return;
      }
      syncUi();
      window.setTimeout(stepNext, 420);
      return;
    }

    // All enemy intents resolved -> advance to next player turn
    const turnEvents = startNextPlayerTurn(state);
    if (turnEvents.length > 0) {
      renderer.addEventsFeedback(turnEvents, state);
    }
    state.isEnemyActing = false;
    const afterPhase = getPhase();
    if (afterPhase === 'victory') sound.victory();
    else if (afterPhase === 'defeat') sound.defeat();
    else if (afterPhase === 'reward') {
      sound.victory();
      ui.showToast(`${state.sectorName} Cleared`);
    } else if (state.bannerText) {
      ui.showToast(state.bannerText);
      state.bannerText = null;
    }
    syncUi();
  };

  window.setTimeout(stepNext, 260);
}

const ui = new GameUI(uiRoot, {
  onStart: startRun,
  onSelectHero: (heroId) => {
    if (state.phase !== 'playing' || state.isEnemyActing) return;
    sound.select();
    state.selectedUnitId = heroId;
    const h = state.units.find((u) => u.id === heroId);
    state.actionMode = h && h.moved && !h.acted ? 'skill0' : 'move';
    syncUi();
  },
  onSelectAction: (mode: SelectedActionMode) => {
    if (state.phase !== 'playing' || state.isEnemyActing) return;
    sound.select();
    state.actionMode = mode;
    syncUi();
  },
  onEndTurn: runEnemyTurnSequence,
  onUndo: () => {
    if (state.phase !== 'playing' || state.isEnemyActing) return;
    state = undoLastStep(state);
    sound.select();
    syncUi();
  },
  onResetTurn: () => {
    if (state.phase !== 'playing' || state.isEnemyActing) return;
    state = resetCurrentTurn(state);
    sound.select();
    ui.showToast('Turn Reset');
    syncUi();
  },
  onToggleMute: () => {
    sound.unlock();
    const muted = sound.toggleMute();
    ui.setMuted(muted);
    syncUi();
  },
  onTogglePause: () => {
    if (state.phase === 'playing') {
      prevPhaseBeforePause = state.phase;
      state.phase = 'paused';
    } else if (state.phase === 'paused') {
      state.phase = prevPhaseBeforePause;
    }
    syncUi();
  },
  onRestartRun: () => {
    startRun(ui.getSelectedSquad());
  },
  onReturnTitle: () => {
    state = createNewRun(ui.getSelectedSquad(), 'title');
    syncUi();
  },
  onPickRelic: (relicId: RelicId | null) => {
    sound.select();
    state = claimRewardAndAdvance(state, relicId);
    ui.showToast(`Isle ${state.sectorIndex + 1} · ${state.sectorName}`);
    syncUi();
  },
});

// Canvas pointer interactions (hover preview + click move/cast/select)
const canvas = renderer.getCanvas();
let lastHoverKey = '';

canvas.addEventListener('pointermove', (e) => {
  if (state.phase !== 'playing') return;
  const g = renderer.screenToGrid(e.clientX, e.clientY, state);
  const k = g ? `${g.x},${g.y}` : '';
  if (k !== lastHoverKey) {
    lastHoverKey = k;
    state.hoverPos = g;
    if (g && state.actionMode !== 'move') sound.hover();
    syncUi();
  }
});

canvas.addEventListener('pointerleave', () => {
  state.hoverPos = null;
  lastHoverKey = '';
  syncUi();
});

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (state.phase !== 'playing' || state.isEnemyActing) return;
  const g = renderer.screenToGrid(e.clientX, e.clientY, state);
  if (!g) return;

  const clickedUnit = getUnitAt(state.units, g.x, g.y);
  const selectedHero = state.units.find((u) => u.id === state.selectedUnitId && u.team === 'player' && u.hp > 0);

  // If currently in skill targeting mode, attempt cast first (supports self-target & swaps!)
  if (selectedHero && !selectedHero.acted && (state.actionMode === 'skill0' || state.actionMode === 'skill1')) {
    const idx: 0 | 1 = state.actionMode === 'skill0' ? 0 : 1;
    const preview = previewSkill(state, selectedHero.id, idx, g);
    if (preview.valid) {
      const events = castHeroSkill(state, selectedHero.id, idx, g);
      renderer.addEventsFeedback(events, state);
      playEventAudio(events);
      const nextPhase = getPhase();
      if (nextPhase === 'victory' || nextPhase === 'reward') {
        sound.victory();
      } else if (nextPhase === 'defeat') {
        sound.defeat();
      } else {
        if (events.some((ev) => ev.type === 'harmony_proc')) {
          ui.showToast('Triad Harmony · +1 Shield');
        }
        selectNextReadyHero();
      }
      syncUi();
      return;
    }
  }

  // Click another friendly hero to switch selection quickly
  if (clickedUnit && clickedUnit.team === 'player') {
    sound.select();
    state.selectedUnitId = clickedUnit.id;
    state.actionMode = clickedUnit.moved && !clickedUnit.acted ? 'skill0' : 'move';
    syncUi();
    return;
  }

  // Attempt move
  if (selectedHero && state.actionMode === 'move' && !selectedHero.moved) {
    const reach = getReachableTiles(state, selectedHero);
    if (reach.some((p) => p.x === g.x && p.y === g.y)) {
      const events = moveHero(state, selectedHero.id, g);
      renderer.addEventsFeedback(events, state);
      playEventAudio(events);
      // Smoothly switch to primary skill after moving!
      state.actionMode = 'skill0';
      syncUi();
    }
  }
});

// Unified keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (state.phase === 'title') {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      startRun(ui.getSelectedSquad());
    }
    return;
  }

  if (e.key === 'h' || e.key === 'H') {
    if (state.phase === 'playing') {
      ui.toggleGuide();
      syncUi();
    }
    return;
  }

  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
    if (ui.isGuideOpen()) {
      ui.toggleGuide();
      syncUi();
      return;
    }
    if (state.phase === 'playing') {
      prevPhaseBeforePause = state.phase;
      state.phase = 'paused';
      syncUi();
    } else if (state.phase === 'paused') {
      state.phase = prevPhaseBeforePause;
      syncUi();
    }
    return;
  }

  if (e.key === 'm' || e.key === 'M') {
    sound.unlock();
    ui.setMuted(sound.toggleMute());
    syncUi();
    return;
  }

  if (state.phase !== 'playing' || state.isEnemyActing) return;

  if (e.key === '1') {
    state.actionMode = 'move';
    sound.select();
    syncUi();
  } else if (e.key === '2') {
    state.actionMode = 'skill0';
    sound.select();
    syncUi();
  } else if (e.key === '3') {
    state.actionMode = 'skill1';
    sound.select();
    syncUi();
  } else if (e.key === 'u' || e.key === 'U') {
    state = undoLastStep(state);
    sound.select();
    syncUi();
  } else if (e.key === 'z' || e.key === 'Z') {
    state = resetCurrentTurn(state);
    sound.select();
    ui.showToast('Turn Reset');
    syncUi();
  } else if (e.key === 'Tab') {
    e.preventDefault();
    const heroes = state.units.filter((u) => u.team === 'player' && u.hp > 0);
    if (heroes.length > 0) {
      const idx = heroes.findIndex((h) => h.id === state.selectedUnitId);
      const next = heroes[(idx + 1) % heroes.length]!;
      state.selectedUnitId = next.id;
      state.actionMode = next.moved && !next.acted ? 'skill0' : 'move';
      sound.select();
      syncUi();
    }
  } else if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    runEnemyTurnSequence();
  }
});

// Clear hover & stuck states on window blur
window.addEventListener('blur', () => {
  state.hoverPos = null;
  lastHoverKey = '';
});

// Initial sync & clamped 60fps loop (rendering decoupled from React/DOM!)
spriteAtlas.onReady(() => {
  if (state.phase === 'title') ui.refreshTitlePortraits();
  else syncUi();
});
syncUi();
let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  renderer.render(state, lastPreview, dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
