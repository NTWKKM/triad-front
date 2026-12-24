import React, { useMemo, useState } from 'react';
import {
  BattleState,
  GameEvent,
  Locale,
  STATUS_ACID,
  STATUS_FIRE,
  STATUS_FROZEN,
  STATUS_SUBMERGED,
  STATUS_WEBBED,
  TurnRiskAnalysis,
  UnitState,
  Vec2i,
} from '../core/types';
import {
  ANCIENT_REMNANTS,
  BATTLE_MUTATORS,
  ENEMY_DEFS,
  MAP_ARCHETYPE_META,
  PLAYER_UNIT_DEFS,
  RARITY_META,
  RARITY_ORDER,
  WEAPONS,
  aggregateRemnantEffects,
  formatAggregatedSummary,
  getEnemyTraitLabel,
  getMutatorDesc,
  getMutatorName,
  getMutatorShort,
  getRarityLabel,
  getRemnantDesc,
  getRemnantName,
  getRemnantShort,
} from '../data/content';
import { canUnitUseWeapon, getEnemyEffectiveDamage, getTile, getUnitAt } from '../core/geometry';
import { t } from '../data/locales';
import { BeaconTowerIcon, MoveSchematicIcon, WeaponSchematicIcon } from './TacticalIcons';
import {
  AlertTriangle,
  CheckCircle2,
  FastForward,
  Gamepad2,
  Gem,
  Hash,
  Pause,
  RotateCcw,
  Settings,
  Shield,
  Target,
  Undo2,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  XCircle,
} from 'lucide-react';

interface BattleHudProps {
  state: BattleState;
  missionNameKey: string;
  locale: Locale;
  selectedUnitId: number | null;
  activeMode: 'MOVE' | 'WEAPON';
  selectedWeaponIndex: number;
  hoveredTile: Vec2i | null;
  turnRisk: TurnRiskAnalysis;
  previewRisk: TurnRiskAnalysis | null;
  previewEvents?: GameEvent[] | null;
  playbackLabel: string | null;
  showAttackOrder?: boolean;
  onToggleAttackOrder?: () => void;
  muted: boolean;
  gamepadConnected: boolean;
  tutorialStep: number | null;
  onSelectUnit: (unitId: number) => void;
  onSelectMoveMode: () => void;
  onSelectWeapon: (weaponIndex: number) => void;
  onRepair: () => void;
  onUndoMove: () => void;
  onResetTurn: () => void;
  onEndTurn: () => void;
  onConfirmDeployment: () => void;
  onSkipPlayback: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onPause: () => void;
  onToggleLocale: () => void;
  onAdvanceTutorial: () => void;
}

function getTileRuleHint(
  terrain: string,
  hasStructure: boolean,
  locale: Locale
): string {
  if (hasStructure) {
    return locale === 'th'
      ? 'ปกป้องสิ่งก่อสร้างนี้ — หากถูกโจมตีจะเสียค่า Beacon Grid'
      : 'Protected structure — taking damage reduces your Beacon Grid.';
  }
  if (terrain === 'WATER') {
    return locale === 'th'
      ? 'น้ำลึก — ศัตรูทั่วไปตกน้ำจะจมทันที (ยูนิตใหญ่/บินไม่จม)'
      : 'Deep Water — Non-massive ground enemies drown instantly.';
  }
  if (terrain === 'CHASM') {
    return locale === 'th'
      ? 'เหวลึก — ผลักยูนิตภาคพื้นตกเหวเพื่อกำจัดทันที'
      : 'Chasm — Instant kill for any non-flying unit pushed in.';
  }
  if (terrain === 'MOUNTAIN') {
    return locale === 'th'
      ? 'แนวหิน — กั้นทางเดิน และสร้างดาเมจชน +1 เมื่อผลักศัตรูกระแทก'
      : 'Mountain — Blocks movement & deals +1 Bump damage on push impact.';
  }
  if (terrain === 'CRACKED_MOUNTAIN') {
    return locale === 'th'
      ? 'หินร้าว — ถูกโจมตีหรือชนอีกครั้งจะพังทลายเป็นทางเดิน'
      : 'Cracked Mountain — One more hit or bump shatters it into Rubble.';
  }
  if (terrain === 'RUBBLE') {
    return locale === 'th'
      ? 'ซากหิน — เดินผ่านและต่อสู้ได้ตามปกติ'
      : 'Rubble — Passable terrain left by destroyed rock or buildings.';
  }
  return locale === 'th'
    ? 'พื้นปกติ — เดินทางและตั้งรับได้อย่างอิสระ'
    : 'Solid ground — Clear footing for movement and positioning.';
}

export const BattleHud: React.FC<BattleHudProps> = ({
  state,
  missionNameKey,
  locale,
  selectedUnitId,
  activeMode,
  selectedWeaponIndex,
  hoveredTile,
  turnRisk,
  previewRisk,
  previewEvents = null,
  playbackLabel,
  showAttackOrder = true,
  onToggleAttackOrder,
  muted,
  gamepadConnected,
  tutorialStep,
  onSelectUnit,
  onSelectMoveMode,
  onSelectWeapon,
  onRepair,
  onUndoMove,
  onResetTurn,
  onEndTurn,
  onConfirmDeployment,
  onSkipPlayback,
  onToggleMute,
  onOpenSettings,
  onPause,
  onToggleLocale,
  onAdvanceTutorial,
}) => {
  const [remnantsOpen, setRemnantsOpen] = useState(false);

  const playerUnits = Object.values(state.units)
    .filter((u) => u.team === 'PLAYER')
    .sort((a, b) => a.id - b.id);

  const livingPlayers = playerUnits.filter((u) => u.hp > 0);
  const allUnitsActed =
    livingPlayers.length > 0 &&
    livingPlayers.every((u) => u.acted && !u.bonusMoveAvailable);
  const livingEnemies = Object.values(state.units).filter((u) => u.team === 'ENEMY' && u.hp > 0);

  const remAgg = useMemo(
    () => aggregateRemnantEffects(state.activeRemnants ?? []),
    [state.activeRemnants]
  );
  const remSummary = useMemo(
    () => formatAggregatedSummary(remAgg, locale),
    [remAgg, locale]
  );

  const groupedActiveRemnants = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rid of state.activeRemnants ?? []) {
      counts.set(rid, (counts.get(rid) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort(([idA], [idB]) => {
      const rA = RARITY_ORDER.indexOf(ANCIENT_REMNANTS[idA]?.rarity ?? 'COMMON');
      const rB = RARITY_ORDER.indexOf(ANCIENT_REMNANTS[idB]?.rarity ?? 'COMMON');
      return rB - rA;
    });
  }, [state.activeRemnants]);

  const beaconRisk = turnRisk.exactIntegrityLoss;
  const isResolving = playbackLabel !== null;
  const isDeployment = state.phase === 'DEPLOYMENT';
  const archetypeMeta = state.mapArchetype ? MAP_ARCHETYPE_META[state.mapArchetype] : null;
  const activeMutators = state.mutators ?? [];

  const selectedUnit: UnitState | null = selectedUnitId ? state.units[selectedUnitId] ?? null : null;
  const selectedWeaponSlot =
    selectedUnit && activeMode === 'WEAPON' ? selectedUnit.weapons[selectedWeaponIndex] ?? null : null;
  const selectedWeaponDef = selectedWeaponSlot ? WEAPONS[selectedWeaponSlot.weaponId] ?? null : null;

  const inspectedTile = hoveredTile ? getTile(state, hoveredTile) : null;
  const inspectedUnit = hoveredTile ? getUnitAt(state, hoveredTile) : null;
  const inspectedEnv = inspectedTile
    ? state.envTelegraphs.find((e) => e.pos.x === inspectedTile.x && e.pos.y === inspectedTile.y)
    : null;
  const inspectedOrderNum =
    inspectedUnit && inspectedUnit.team === 'ENEMY'
      ? state.enemyOrder.indexOf(inspectedUnit.id) + 1
      : 0;

  const bonus = state.bonusObjective;
  const bonusProgress =
    bonus.kind === 'KILL_FOUR'
      ? ` (${Math.min(state.enemiesKilled, bonus.targetCount)}/${bonus.targetCount})`
      : bonus.kind === 'ENV_KILL'
      ? ` (${Math.min(state.envKills, bonus.targetCount)}/${bonus.targetCount})`
      : '';

  // Concise human-readable tactical summary of hovered weapon preview
  const livePreviewSummary = useMemo(() => {
    if (!previewEvents || previewEvents.length === 0) return null;
    const parts: string[] = [];
    let totalDmg = 0;
    let bumps = 0;
    let pushes = 0;
    let kills = 0;
    let drowns = 0;
    for (const ev of previewEvents) {
      if (ev.type === 'DAMAGED' && ev.amount > 0) totalDmg += ev.amount;
      if (ev.type === 'PUSHED') pushes++;
      if (ev.type === 'COLLIDED') bumps++;
      if (ev.type === 'UNIT_DIED') {
        if (ev.reason === 'WATER' || ev.reason === 'CHASM') drowns++;
        else kills++;
      }
    }
    if (totalDmg > 0) parts.push(`${totalDmg} DMG`);
    if (pushes > 0) parts.push(locale === 'th' ? `ผลัก ${pushes}` : `Push ×${pushes}`);
    if (bumps > 0) parts.push(locale === 'th' ? `ชน +${bumps} DMG` : `Bump +${bumps}`);
    if (drowns > 0) parts.push(locale === 'th' ? `ตกน้ำ/เหว ×${drowns}` : `Instant Kill ×${drowns}`);
    if (kills > 0) parts.push(locale === 'th' ? `กำจัด ×${kills}` : `Eliminate ×${kills}`);
    if (previewRisk && previewRisk.exactIntegrityLoss < beaconRisk) {
      const saved = beaconRisk - previewRisk.exactIntegrityLoss;
      parts.push(locale === 'th' ? `เซฟ Grid +${saved}` : `Saves +${saved} Grid`);
    }
    if (previewRisk && previewRisk.friendlyFireHits.length > 0) {
      parts.push(
        locale === 'th'
          ? `ศัตรูยิงกันเอง ×${previewRisk.friendlyFireHits.length}`
          : `Friendly Fire ×${previewRisk.friendlyFireHits.length}`
      );
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }, [previewEvents, previewRisk, beaconRisk, locale]);

  const turnsRemaining = Math.max(0, state.maxTurns - state.turnNumber + 1);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 md:p-3.5">
      {/* ================================================================= */}
      {/* TOP PERIMETER COMMAND BAR (Power Grid · Turns · Mission · Utils)  */}
      {/* ================================================================= */}
      <div className="flex items-start justify-between gap-2.5">
        {/* Top-Left: Iconic Power Grid & Turns Module */}
        <div className="pointer-events-auto itb-panel flex items-center gap-2 sm:gap-3.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 shrink-0">
          {/* Beacon Grid Power Cells */}
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-2 sm:gap-3 mb-1">
              <span className="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[#cbd5e1] whitespace-nowrap">
                <BeaconTowerIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t(locale, 'HUD_INTEGRITY')}</span>
                <span className="sm:hidden">GRID</span>
              </span>
              <span className="font-mono-tab text-[11px] sm:text-xs font-bold text-[#fbbf24]">
                {state.integrity}/{state.maxIntegrity}
              </span>
            </div>
            <div
              className="flex items-center gap-0.5 sm:gap-1"
              role="meter"
              aria-label="Beacon Grid Integrity"
              aria-valuenow={state.integrity}
              aria-valuemax={state.maxIntegrity}
            >
              {Array.from({ length: Math.min(state.maxIntegrity, 12) }).map((_, idx) => {
                const filledCount =
                  state.maxIntegrity > 12
                    ? Math.round((state.integrity / state.maxIntegrity) * 12)
                    : state.integrity;
                const isFilled = idx < filledCount;
                const isThreatened = isFilled && idx >= filledCount - beaconRisk;
                return (
                  <span
                    key={idx}
                    className={`w-2.5 h-3.5 sm:w-4 sm:h-5 transition-opacity ${
                      isThreatened
                        ? 'itb-grid-cell-risk'
                        : isFilled
                        ? 'itb-grid-cell-lit'
                        : 'itb-grid-cell-empty'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="h-8 sm:h-10 w-px bg-[#233e59]" />

          {/* Turns Remaining (Into the Breach Countdown Readout) */}
          <div className="flex flex-col items-center min-w-[44px] sm:min-w-[66px]">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#9cb4c9]">
              {t(locale, 'HUD_TURN')}
            </span>
            <div className="font-display text-xl sm:text-2xl font-extrabold leading-none text-white tabular-nums">
              {state.turnNumber}
              <span className="text-xs sm:text-sm font-semibold text-[#7e9ab5]">/{state.maxTurns}</span>
            </div>
            <div className="flex items-center gap-0.5 sm:gap-1 mt-1">
              {Array.from({ length: state.maxTurns }).map((_, ti) => (
                <span
                  key={ti}
                  className={`h-1 sm:h-1.5 w-2 sm:w-3 ${
                    ti < state.turnNumber - 1
                      ? 'bg-[#2dd4bf]'
                      : ti === state.turnNumber - 1
                      ? 'bg-[#fbbf24]'
                      : 'bg-[#1a3047]'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="hidden sm:block h-10 w-px bg-[#233e59]" />

          {/* Mission Name & Instant Threat Status */}
          <div className="hidden sm:flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#eef4f8] whitespace-nowrap">
              {state.mode === 'ENDLESS' && (
                <span
                  data-endless-wave={state.endlessWave ?? 1}
                  className="font-mono-tab text-[#fda4af]"
                >
                  {t(locale, 'ENDLESS_WAVE')} {state.endlessWave ?? 1}
                  {state.isBossMission ? ` · ${t(locale, 'ENDLESS_BOSS_WAVE')}` : ''} ·
                </span>
              )}
              <span>{t(locale, missionNameKey)}</span>
              {archetypeMeta && (
                <span className="hidden xl:inline font-mono-tab text-[10px] font-medium text-[#7e9ab5]">
                  · {locale === 'th' ? archetypeMeta.nameTh : archetypeMeta.nameEn}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs mt-0.5 whitespace-nowrap">
              {isDeployment ? (
                <span className="text-[#34d399] font-bold">{t(locale, 'DEPLOY_BANNER_TITLE')}</span>
              ) : beaconRisk > 0 ? (
                <span className="inline-flex items-center gap-1 text-[#fca5a5] font-bold tabular-nums">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#ef4444]" />
                  {t(locale, 'PREV_INTEGRITY_RISK')}: -{beaconRisk}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#5eead4] font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#2dd4bf]" />
                  {t(locale, 'PREV_SAFE')}
                </span>
              )}
              {!isDeployment && previewRisk && previewRisk.exactIntegrityLoss !== beaconRisk && (
                <span
                  className={`font-mono-tab text-[11px] font-bold ${
                    previewRisk.exactIntegrityLoss < beaconRisk
                      ? 'text-[#34d399]'
                      : 'text-[#f87171]'
                  }`}
                >
                  → {previewRisk.exactIntegrityLoss === 0 ? 'SAFE' : `-${previewRisk.exactIntegrityLoss}`}
                </span>
              )}
              <span className="hidden 2xl:inline text-[11px] font-mono-tab text-[#7e9ab5]">
                · {turnsRemaining} {locale === 'th' ? 'เทิร์นที่เหลือ' : turnsRemaining === 1 ? 'turn left' : 'turns left'}
              </span>
            </div>
          </div>

          {/* Bonus Objective Inline */}
          <div className="hidden xl:flex items-center gap-2 pl-3.5 border-l border-[#233e59]">
            {bonus.failed ? (
              <XCircle className="w-4 h-4 text-[#f87171] shrink-0" />
            ) : bonus.completed ? (
              <CheckCircle2 className="w-4 h-4 text-[#4ade80] shrink-0" />
            ) : (
              <Target className="w-4 h-4 text-[#fbbf24] shrink-0" />
            )}
            <div className="text-xs leading-tight">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#9cb4c9]">
                {t(locale, 'BONUS_LABEL')}
              </div>
              <div
                className={`font-semibold whitespace-nowrap ${
                  bonus.failed
                    ? 'text-[#f87171] line-through'
                    : bonus.completed
                    ? 'text-[#4ade80]'
                    : 'text-[#fde68a]'
                }`}
              >
                {t(locale, `BONUS_${bonus.kind}`)}
                {bonusProgress}
              </div>
            </div>
          </div>

          {/* Active Ancient Remnants Toggle */}
          {state.activeRemnants && state.activeRemnants.length > 0 && (
            <button
              type="button"
              data-hud-remnants-toggle="true"
              onClick={() => setRemnantsOpen((o) => !o)}
              className="flex items-center gap-1.5 pl-3 border-l border-[#233e59] text-left hover:opacity-90 cursor-pointer"
            >
              <Gem className="w-4 h-4 text-[#facc15] shrink-0" />
              <div className="text-xs leading-tight">
                <div className="text-[10px] font-bold text-[#fcd34d]">
                  {t(locale, 'HUD_REMNANTS')}
                </div>
                <div className="font-mono-tab font-bold text-[#fef08a] whitespace-nowrap">
                  {state.activeRemnants.length} {locale === 'th' ? 'ชิ้น' : 'Active'}
                </div>
              </div>
            </button>
          )}
        </div>

        {/* Top-Right: Compact Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
          {gamepadConnected && (
            <div className="hidden md:flex items-center gap-1.5 px-2.5 h-10 itb-panel-flat text-[#5eead4] text-xs font-semibold">
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>{t(locale, 'HUD_CONTROLLER')}</span>
            </div>
          )}

          {onToggleAttackOrder && (
            <button
              type="button"
              tabIndex={-1}
              title={locale === 'th' ? 'แสดง/ซ่อน ลำดับโจมตีศัตรู [O]' : 'Toggle Enemy Attack Order [O]'}
              aria-label={locale === 'th' ? 'สลับลำดับโจมตีศัตรู' : 'Toggle Attack Order'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAttackOrder();
              }}
              className={`hidden sm:flex h-10 px-2.5 items-center gap-1.5 text-xs font-bold cursor-pointer border transition-colors ${
                showAttackOrder
                  ? 'bg-[#173049] border-[#fbbf24] text-[#fde68a]'
                  : 'bg-[#0b1725]/95 border-[#25415e] text-[#8fa9c2] hover:text-white'
              }`}
            >
              <Hash className="w-3.5 h-3.5" />
              <span className="font-mono-tab">[O]</span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLocale();
            }}
            className="h-8 sm:h-10 px-2 sm:px-3 itb-btn-secondary text-[11px] sm:text-xs font-bold cursor-pointer"
          >
            {locale === 'en' ? 'TH' : 'EN'}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center itb-btn-secondary cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#f87171]" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={t(locale, 'BTN_SETTINGS')}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center itb-btn-secondary cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={t(locale, 'PAUSE_TITLE')}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center itb-btn-secondary cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* === STEP-BY-STEP ENEMY TURN PLAYBACK BANNER === */}
      {playbackLabel && (
        <div className="pointer-events-none flex justify-center mt-2">
          <div
            data-playback-banner="true"
            className="pointer-events-auto flex items-center gap-3 bg-[#1d0d13]/96 border-2 border-[#ef4444] px-4 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.65)]"
          >
            <span className="text-[11px] font-mono-tab font-bold uppercase tracking-wider text-[#fca5a5]">
              {t(locale, 'PLAYBACK_RESOLVING')}
            </span>
            <span className="h-3.5 w-px bg-[#7f1d1d]" />
            <span className="text-xs font-bold text-white">{playbackLabel}</span>
            <button
              type="button"
              data-skip-playback="true"
              onClick={onSkipPlayback}
              className="ml-2 flex items-center gap-1 px-2.5 py-1 bg-[#2b151e] hover:bg-[#471f2e] border border-[#ef4444] text-[11px] font-bold text-[#fecaca] cursor-pointer"
            >
              <FastForward className="w-3 h-3" />
              <span>{t(locale, 'PLAYBACK_SKIP_BTN')}</span>
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MIDDLE ZONE: Left Into-the-Breach Squad Rail + Turn Controls      */}
      {/* ================================================================= */}
      <div className="flex-1 flex items-center justify-between py-2 pointer-events-none min-h-0">
        {/* DESKTOP LEFT SQUAD RAIL (Into the Breach signature!) */}
        <div className="hidden lg:flex flex-col gap-2 w-[224px] shrink-0">
          {/* 3 Squad Mech Cards */}
          <div className="pointer-events-auto flex flex-col gap-1.5">
            {playerUnits.map((unit, idx) => {
              const def = PLAYER_UNIT_DEFS[unit.defId];
              const isSelected = unit.id === selectedUnitId;
              const disabled = unit.hp <= 0;
              const isWebbed = (unit.statuses & STATUS_WEBBED) !== 0;
              const isSubmerged = (unit.statuses & STATUS_SUBMERGED) !== 0;
              const canMove = !disabled && !isWebbed && (!unit.moved || Boolean(unit.bonusMoveAvailable));
              const canFire = !disabled && !unit.acted && !isSubmerged;

              const statusLabel = disabled
                ? t(locale, 'HUD_DISABLED')
                : unit.acted && !unit.bonusMoveAvailable
                ? t(locale, 'HUD_DONE')
                : isWebbed
                ? t(locale, 'HUD_WEBBED')
                : isSubmerged
                ? t(locale, 'HUD_SUBMERGED')
                : unit.moved
                ? locale === 'th'
                  ? 'พร้อมยิง [Q/E]'
                  : 'Ready to Fire'
                : t(locale, 'HUD_ACT');

              return (
                <button
                  key={unit.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectUnit(unit.id)}
                  className={`flex items-center gap-2 p-2 border-2 text-left transition-all cursor-pointer ${
                    disabled
                      ? 'bg-[#08121e]/85 border-[#1a2b3d] opacity-50 cursor-not-allowed'
                      : isSelected
                      ? 'bg-[#142c47] border-[#fbbf24] shadow-[0_0_0_1px_#fbbf24,0_5px_0_rgba(3,9,17,0.65)] translate-x-1'
                      : 'bg-[#0b1929]/95 border-[#25425e] hover:border-[#4b7aa6] shadow-[0_4px_0_rgba(3,9,17,0.5)]'
                  }`}
                >
                  {def?.portraitPath && (
                    <div
                      className={`relative w-12 h-12 shrink-0 border-2 overflow-hidden ${
                        isSelected ? 'border-[#fbbf24]' : 'border-[#2c4b6b]'
                      }`}
                    >
                      <img
                        src={def.portraitPath}
                        alt={t(locale, unit.nameKey)}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-cover ${
                          unit.acted && !unit.bonusMoveAvailable ? 'grayscale-[45%] opacity-75' : ''
                        }`}
                      />
                      <span
                        className={`absolute top-0 left-0 px-1.5 py-0.2 text-[10px] font-mono-tab font-extrabold ${
                          isSelected
                            ? 'bg-[#fbbf24] text-[#07101b]'
                            : 'bg-[#07101b]/90 text-[#fbbf24]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-sm font-bold tracking-wide text-white truncate">
                        {t(locale, unit.nameKey)}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {unit.armor && (
                          <span title={t(locale, 'HUD_ARMOR')}>
                            <Shield className="w-3 h-3 text-[#fbbf24]" />
                          </span>
                        )}
                        {unit.flying && (
                          <span title="Flying">
                            <Wind className="w-3 h-3 text-[#38bdf8]" />
                          </span>
                        )}
                        <span className="font-mono-tab text-[10px] font-bold text-[#fbbf24]">
                          L{unit.level}
                        </span>
                      </div>
                    </div>

                    {/* Chunky Green HP Pips */}
                    <div className="flex items-center gap-0.5 my-1">
                      {Array.from({ length: unit.maxHp }).map((_, hi) => (
                        <span
                          key={hi}
                          className={`h-2 flex-1 max-w-[16px] border border-[#050b14] ${
                            hi < unit.hp ? 'bg-[#22c55e]' : 'bg-[#122233]'
                          }`}
                        />
                      ))}
                      <span className="font-mono-tab text-[10px] font-bold text-[#cbd5e1] ml-1">
                        {unit.hp}/{unit.maxHp}
                      </span>
                    </div>

                    {/* Clear Action Economy Dots (Move / Attack) + Status */}
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span
                        className={`font-semibold truncate ${
                          disabled
                            ? 'text-[#64748b]'
                            : unit.acted && !unit.bonusMoveAvailable
                            ? 'text-[#64748b]'
                            : isWebbed
                            ? 'text-[#e879f9]'
                            : unit.moved
                            ? 'text-[#fbbf24]'
                            : 'text-[#5eead4]'
                        }`}
                      >
                        {statusLabel}
                      </span>
                      {!disabled && (
                        <span className="flex items-center gap-1 shrink-0 font-mono-tab text-[9px]">
                          <span className={canMove ? 'text-[#38bdf8]' : 'text-[#334155]'}>MV</span>
                          <span className={canFire ? 'text-[#fbbf24]' : 'text-[#334155]'}>ATK</span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Turn Control Cluster directly beneath Squad Rail (Desktop) */}
          {!isDeployment && (
            <div className="pointer-events-auto itb-panel p-2 space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isResolving || state.undoMoveStack.length === 0}
                  onClick={onUndoMove}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-bold border transition-colors whitespace-nowrap ${
                    !isResolving && state.undoMoveStack.length > 0
                      ? 'itb-btn-secondary cursor-pointer'
                      : 'bg-[#08121d] text-[#455c73] border-[#172a3e] cursor-not-allowed'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{locale === 'th' ? 'ย้อนเดิน' : 'Undo'}</span>
                </button>

                <button
                  type="button"
                  disabled={isResolving || state.resetTurnUsed || state.difficulty === 'IRONMAN'}
                  onClick={onResetTurn}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-bold border transition-colors whitespace-nowrap ${
                    !isResolving && !state.resetTurnUsed && state.difficulty !== 'IRONMAN'
                      ? 'bg-[#1a2433] hover:bg-[#27364c] text-[#fde68a] border-[#6b5320] cursor-pointer'
                      : 'bg-[#08121d] text-[#455c73] border-[#172a3e] cursor-not-allowed'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {state.difficulty === 'IRONMAN'
                      ? 'Ironman'
                      : state.resetTurnUsed
                      ? locale === 'th'
                        ? 'ใช้แล้ว'
                        : 'Used'
                      : locale === 'th'
                      ? 'รีเซ็ตเทิร์น'
                      : 'Reset'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                disabled={isResolving}
                onClick={onEndTurn}
                className={`w-full py-2.5 px-3 font-display text-lg font-extrabold tracking-wider uppercase transition-all whitespace-nowrap ${
                  isResolving
                    ? 'bg-[#2a201b] text-[#7c695e] border-2 border-[#3f312a] cursor-not-allowed'
                    : `itb-btn-primary cursor-pointer ${allUnitsActed ? 'itb-endturn-ready' : ''}`
                }`}
              >
                {t(locale, 'BTN_END_TURN')} [T]
              </button>
            </div>
          )}

          {/* Active Battle Mutators */}
          {activeMutators.length > 0 && (
            <div
              data-active-mutators={activeMutators.join(',')}
              className="pointer-events-auto itb-panel-flat border-[#7f1d1d] px-2.5 py-2 space-y-1"
            >
              <div className="text-[10px] font-mono-tab font-bold uppercase tracking-wider text-[#fca5a5]">
                {t(locale, 'MUTATORS_LABEL')}
              </div>
              {activeMutators.map((mid) => {
                const m = BATTLE_MUTATORS[mid];
                if (!m) return null;
                return (
                  <div
                    key={mid}
                    title={getMutatorDesc(mid, locale)}
                    className="flex items-center justify-between gap-2 text-[11px] leading-snug"
                  >
                    <span className="font-bold text-white truncate">{getMutatorName(mid, locale)}</span>
                    <span className="font-mono-tab text-[10px] shrink-0" style={{ color: m.accentHex }}>
                      {getMutatorShort(mid, locale)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Active Remnants Drawer */}
          {remnantsOpen && groupedActiveRemnants.length > 0 && (
            <div className="pointer-events-auto itb-panel border-[#facc15] p-2.5 space-y-2 max-h-[250px] overflow-y-auto">
              <div className="flex items-center justify-between gap-2 border-b border-[#1d3650] pb-1.5">
                <span className="text-xs font-bold text-[#fef08a]">
                  {t(locale, 'HUD_REMNANTS')} ({state.activeRemnants.length})
                </span>
                <button
                  type="button"
                  onClick={() => setRemnantsOpen(false)}
                  className="text-[11px] text-[#9cb4c9] hover:text-white cursor-pointer"
                >
                  {t(locale, 'BTN_CLOSE')}
                </button>
              </div>
              {remSummary.length > 0 && (
                <div className="text-[10px] font-mono-tab text-[#5eead4] leading-snug">
                  {remSummary.join(' · ')}
                </div>
              )}
              <div className="space-y-1">
                {groupedActiveRemnants.map(([rid, count]) => {
                  const def = ANCIENT_REMNANTS[rid];
                  if (!def) return null;
                  const meta = RARITY_META[def.rarity];
                  return (
                    <div key={rid} className={`p-1.5 border ${meta.bgClass} ${meta.borderClass} text-[11px]`}>
                      <div className="flex items-center justify-between gap-1">
                        <span className={`font-bold truncate ${meta.textClass}`}>
                          {getRemnantName(rid, locale)}
                          {count > 1 ? ` ×${count}` : ''}
                        </span>
                        <span className="text-[9px] font-mono-tab opacity-80 shrink-0">
                          {getRarityLabel(def.rarity, locale)}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#cbd5e1]">{getRemnantShort(rid, locale)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Side: Contextual Tutorial Tip (only on Mission 1) */}
        <div className="flex flex-col items-end gap-2 max-w-[270px]">
          {tutorialStep !== null && (
            <div className="pointer-events-auto itb-panel border-[#fbbf24] p-3.5">
              <div className="font-display text-base font-bold text-[#fbbf24] mb-1">
                {t(locale, `TUT_STEP_${tutorialStep}_TITLE`)}
              </div>
              <p className="text-xs text-[#d6e4f0] leading-relaxed mb-3">
                {t(locale, `TUT_STEP_${tutorialStep}_BODY`)}
              </p>
              <button
                type="button"
                onClick={onAdvanceTutorial}
                className="itb-btn-primary px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                {tutorialStep < 3 ? (locale === 'en' ? 'Next Tip' : 'ข้อถัดไป') : t(locale, 'TUT_GOT_IT')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* BOTTOM PERIMETER: Weapon Action Dock (Center) + Inspector (Right) */}
      {/* ================================================================= */}
      <div className="pointer-events-none flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-2">
        {/* Mobile-only compact Squad Strip + Pinned End Turn */}
        <div className="pointer-events-auto flex lg:hidden items-center justify-between gap-1.5 pb-0.5">
          <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto">
            {playerUnits.map((unit, idx) => {
              const isSelected = unit.id === selectedUnitId;
              const disabled = unit.hp <= 0;
              return (
                <button
                  key={unit.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectUnit(unit.id)}
                  className={`px-2 py-1.5 border text-left text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    disabled
                      ? 'bg-[#07101b]/80 border-[#1b2c40] opacity-50'
                      : isSelected
                      ? 'bg-[#142c47] border-[#fbbf24] text-white'
                      : 'bg-[#0b1929]/95 border-[#25425e] text-[#cbd5e1]'
                  }`}
                >
                  <span className="font-mono-tab text-[#fbbf24] mr-1">[{idx + 1}]</span>
                  <span className="hidden sm:inline">{t(locale, unit.nameKey)}</span>
                  <span className="font-mono-tab text-[#4ade80] ml-1">
                    {unit.hp}/{unit.maxHp}
                  </span>
                </button>
              );
            })}
          </div>
          {!isDeployment && (
            <button
              type="button"
              disabled={isResolving}
              onClick={onEndTurn}
              className="itb-btn-primary px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(locale, 'BTN_END_TURN')}
            </button>
          )}
        </div>

        {/* Left desktop spacer to visually center the Weapon Dock with the 8x8 board */}
        <div className="hidden lg:block w-[224px] shrink-0" />

        {/* BOTTOM-CENTER: Deployment Bar OR Selected Unit Weapon Dock + Live Aim Outcome */}
        <div className="pointer-events-auto flex flex-col items-center gap-1.5 flex-1 max-w-2xl mx-auto w-full">
          {/* Live Tactical Aim Outcome Banner (when hovering a legal target) */}
          {!isDeployment && livePreviewSummary && (
            <div
              data-testid="aim-outcome-banner"
              className="px-3.5 py-1.5 bg-[#091826]/96 border-2 border-[#fbbf24] text-xs font-mono-tab font-bold text-[#fef08a] shadow-[0_6px_18px_rgba(0,0,0,0.6)]"
            >
              {livePreviewSummary}
            </div>
          )}

          {isDeployment ? (
            <div
              data-deployment-bar="true"
              className="itb-panel border-[#10b981] w-full flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
            >
              <div className="min-w-0">
                <div className="font-display text-base font-bold text-[#34d399] tracking-wide">
                  {t(locale, 'DEPLOY_BANNER_TITLE')}
                </div>
                <div className="text-xs text-[#cbd5e1]">{t(locale, 'DEPLOY_BANNER_HINT')}</div>
              </div>
              <button
                type="button"
                data-confirm-deployment="true"
                onClick={onConfirmDeployment}
                className="itb-btn-primary px-5 py-2 font-display text-base font-extrabold tracking-wide uppercase cursor-pointer whitespace-nowrap"
              >
                {t(locale, 'DEPLOY_CONFIRM_BTN')}
              </button>
            </div>
          ) : (
            selectedUnit &&
            selectedUnit.hp > 0 && (
              <div className="itb-panel p-2 w-full">
                <div className="flex items-stretch gap-1.5 overflow-x-auto">
                  {/* MOVE Action Button */}
                  {(() => {
                    const canMoveNow =
                      !isResolving &&
                      (selectedUnit.statuses & (STATUS_WEBBED | STATUS_FROZEN)) === 0 &&
                      ((!selectedUnit.moved && !selectedUnit.acted) ||
                        Boolean(selectedUnit.bonusMoveAvailable));
                    const active = activeMode === 'MOVE' && canMoveNow;
                    return (
                      <button
                        type="button"
                        disabled={!canMoveNow}
                        onClick={onSelectMoveMode}
                        className={`flex items-center gap-2 px-3 py-2 border-2 transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#38bdf8] text-[#07101b] border-[#bae6fd]'
                            : !canMoveNow
                            ? 'bg-[#08121d] text-[#455c73] border-[#172a3e] cursor-not-allowed'
                            : selectedUnit.bonusMoveAvailable
                            ? 'bg-[#12382b] text-[#6ee7b7] border-[#34d399] hover:border-[#a7f3d0] cursor-pointer'
                            : 'bg-[#112438] text-[#e6f0f8] border-[#2d4e70] hover:border-[#38bdf8] cursor-pointer'
                        }`}
                      >
                        <MoveSchematicIcon active={active} className="w-6 h-6 shrink-0" />
                        <div className="text-left">
                          <div className="text-xs font-extrabold leading-tight">
                            {selectedUnit.bonusMoveAvailable ? 'RE-MOVE' : t(locale, 'HUD_MOVE')}
                          </div>
                          <div className="text-[10px] font-mono-tab opacity-85">
                            {selectedUnit.moveRange +
                              (state.turnNumber === 1 ? remAgg.turn1MoveBonus : 0)}{' '}
                            {locale === 'th' ? 'ช่อง' : 'tiles'}
                          </div>
                        </div>
                      </button>
                    );
                  })()}

                  {/* WEAPON Cards with Visual Schematic Glyphs */}
                  {selectedUnit.weapons.map((slot, wIdx) => {
                    const wpn = WEAPONS[slot.weaponId];
                    const usable = !isResolving && canUnitUseWeapon(state, selectedUnit);
                    const isSelectedWpn = activeMode === 'WEAPON' && selectedWeaponIndex === wIdx;
                    const deliveryBonus =
                      wpn.delivery === 'MELEE'
                        ? remAgg.meleeBonusDmg
                        : wpn.delivery === 'LINE'
                        ? remAgg.lineBonusDmg
                        : wpn.delivery === 'ARTILLERY' || wpn.delivery === 'SELF_NOVA'
                        ? remAgg.artilleryBonusDmg
                        : 0;
                    const dmg =
                      wpn.damage > 0
                        ? wpn.damage + slot.upgradedDmg + remAgg.flatWeaponDmg + deliveryBonus
                        : 0;
                    const pushTotal =
                      wpn.pushDistance > 0
                        ? wpn.pushDistance + slot.upgradedPush + remAgg.pushBonus
                        : wpn.pushDistance < 0
                        ? wpn.pushDistance + slot.upgradedPush - remAgg.pushBonus
                        : 0;
                    const isActive = isSelectedWpn && usable;

                    return (
                      <button
                        key={`${slot.weaponId}-${wIdx}`}
                        type="button"
                        disabled={!usable}
                        onClick={() => onSelectWeapon(wIdx)}
                        title={t(locale, wpn.descKey)}
                        className={`flex items-center gap-2.5 px-2.5 py-1.5 text-left border-2 transition-colors flex-1 min-w-[162px] ${
                          isActive
                            ? 'bg-[#f59e0b] text-[#07101b] border-[#fef08a]'
                            : !usable
                            ? 'bg-[#08121d] text-[#455c73] border-[#172a3e] cursor-not-allowed'
                            : 'bg-[#112438] text-[#eef4f8] border-[#2d4e70] hover:border-[#fbbf24] cursor-pointer'
                        }`}
                      >
                        <WeaponSchematicIcon weapon={wpn} active={isActive} className="w-8 h-8 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5 text-xs font-extrabold leading-tight whitespace-nowrap">
                            <span className="truncate">{t(locale, wpn.nameKey)}</span>
                            <span className="font-mono-tab text-[10px] opacity-85 shrink-0">
                              [{wIdx === 0 ? 'Q' : 'E'}]
                            </span>
                          </div>
                          <div className="text-[10.5px] font-mono-tab font-semibold opacity-90 mt-0.5 whitespace-nowrap">
                            {dmg > 0 ? `${dmg} DMG` : wpn.delivery === 'SWAP' ? 'SWAP ⇄' : 'SHIELD'}
                            {wpn.dominoPush || remAgg.bumpChainsDomino
                              ? ' · Domino →'
                              : pushTotal > 0
                              ? ` · Push ${pushTotal} →`
                              : pushTotal < 0
                              ? ` · Pull ${Math.abs(pushTotal)} ←`
                              : wpn.aoePushOutward
                              ? ' · AoE Push ✦'
                              : ''}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {/* REPAIR Action Button */}
                  <button
                    type="button"
                    disabled={
                      isResolving ||
                      selectedUnit.acted ||
                      (selectedUnit.statuses & STATUS_FROZEN) !== 0
                    }
                    onClick={onRepair}
                    title={
                      locale === 'th'
                        ? 'ซ่อม +1 HP และล้างสถานะไฟไหม้/กรด'
                        : 'Heal +1 HP & clear Fire / Acid'
                    }
                    className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-2 transition-colors whitespace-nowrap shrink-0 ${
                      isResolving ||
                      selectedUnit.acted ||
                      (selectedUnit.statuses & STATUS_FROZEN) !== 0
                        ? 'bg-[#08121d] text-[#455c73] border-[#172a3e] cursor-not-allowed'
                        : 'bg-[#102920] hover:bg-[#164232] text-[#86efac] border-[#256348] cursor-pointer'
                    }`}
                  >
                    <Wrench className="w-4 h-4" />
                    <span>{t(locale, 'BTN_REPAIR')}</span>
                  </button>
                </div>

                {/* Clear 1-line Contextual Helper Strip inside the dock */}
                <div className="hidden sm:flex items-center justify-between gap-2 mt-1.5 pt-1.5 border-t border-[#1e3750] text-[11px] text-[#a7bfd4] px-0.5">
                  <span className="truncate">
                    {activeMode === 'WEAPON' && selectedWeaponDef
                      ? t(locale, selectedWeaponDef.descKey)
                      : (selectedUnit.statuses & STATUS_WEBBED) !== 0 && !selectedUnit.acted
                      ? locale === 'th'
                        ? 'ติดใย! เดินไม่ได้ — กด [Q]/[E] เพื่อโจมตีหลุดใย หรือใช้หุ่นตัวอื่นผลักศัตรูออก'
                        : 'Webbed! Cannot move — press [Q]/[E] to attack or use another mech to push the enemy away.'
                      : locale === 'th'
                      ? 'คลิกช่องสีฟ้าเพื่อเดิน หรือกด [Q]/[E] เพื่อเล็งอาวุธ (คลิกขวาเพื่อย้อนเดิน)'
                      : 'Click a highlighted blue tile to move, or press [Q]/[E] to aim weapons (Right-click to undo move).'}
                  </span>
                  <span className="font-mono-tab text-[10px] text-[#7e9ab5] shrink-0">
                    {t(locale, 'HUD_ENEMIES')}: {livingEnemies.length}
                  </span>
                </div>
              </div>
            )
          )}
        </div>

        {/* BOTTOM-RIGHT: Into-the-Breach Tactical Unit & Tile Dossier Inspector */}
        <div className="hidden md:block w-[256px] shrink-0">
          {inspectedTile && (
            <div className="pointer-events-auto itb-panel px-3 py-2.5 text-xs">
              {inspectedUnit ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 border-b border-[#1e3750] pb-1.5">
                    <div className="min-w-0">
                      <div
                        className={`font-display text-base font-bold leading-tight truncate ${
                          inspectedUnit.team === 'PLAYER' ? 'text-[#fbbf24]' : 'text-[#5eead4]'
                        }`}
                      >
                        {inspectedUnit.isAlpha ? '★ ' : ''}
                        {t(locale, inspectedUnit.nameKey)}
                      </div>
                      <div className="text-[10.5px] text-[#9cb4c9] truncate">
                        {inspectedUnit.team === 'PLAYER'
                          ? t(locale, PLAYER_UNIT_DEFS[inspectedUnit.defId]?.roleKey ?? '')
                          : t(locale, ENEMY_DEFS[inspectedUnit.defId]?.roleKey ?? '')}
                      </div>
                    </div>
                    {inspectedOrderNum > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#b91c1c] border border-[#fecaca] font-mono-tab text-[11px] font-extrabold text-white shrink-0">
                        #{inspectedOrderNum}
                      </span>
                    )}
                  </div>

                  {/* HP Pips + Tags */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: inspectedUnit.maxHp }).map((_, i) => (
                        <span
                          key={i}
                          className={`w-3 h-2 border border-[#050b14] ${
                            i < inspectedUnit.hp
                              ? inspectedUnit.team === 'PLAYER'
                                ? 'bg-[#22c55e]'
                                : 'bg-[#f97316]'
                              : 'bg-[#122233]'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono-tab text-[11px] font-bold text-[#e2eef8]">
                      HP {inspectedUnit.hp}/{inspectedUnit.maxHp}
                    </span>
                  </div>

                  {inspectedUnit.team === 'ENEMY' && inspectedUnit.traits && inspectedUnit.traits.length > 0 && (
                    <div className="text-[10px] font-mono-tab text-[#93c5fd]">
                      {t(locale, 'HUD_TRAITS')}:{' '}
                      {inspectedUnit.traits.map((tr) => getEnemyTraitLabel(tr, locale)).join(' · ')}
                    </div>
                  )}

                  {inspectedUnit.team === 'ENEMY' && inspectedUnit.intent && (
                    <div className="pt-1.5 border-t border-[#1e3750] text-[11px] text-[#fca5a5] font-semibold">
                      {locale === 'en' ? 'Attacking: ' : 'กำลังเล็ง: '}
                      {t(locale, WEAPONS[inspectedUnit.intent.weaponId]?.nameKey ?? '')} (
                      {getEnemyEffectiveDamage(
                        state,
                        inspectedUnit,
                        WEAPONS[inspectedUnit.intent.weaponId]?.damage ?? 0
                      )}{' '}
                      DMG)
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 border-b border-[#1e3750] pb-1">
                    <span className="font-display text-base font-bold text-white leading-tight">
                      {inspectedTile.structureHp > 0
                        ? t(locale, 'TILE_STRUCTURE')
                        : inspectedTile.terrain === 'WATER'
                        ? t(locale, 'TILE_WATER')
                        : inspectedTile.terrain === 'CHASM'
                        ? t(locale, 'TILE_CHASM')
                        : inspectedTile.terrain === 'MOUNTAIN'
                        ? t(locale, 'TILE_MOUNTAIN')
                        : inspectedTile.terrain === 'CRACKED_MOUNTAIN'
                        ? t(locale, 'TILE_CRACKED')
                        : inspectedTile.terrain === 'RUBBLE'
                        ? t(locale, 'TILE_RUBBLE')
                        : t(locale, 'TILE_GROUND')}
                    </span>
                    <span className="font-mono-tab text-[10px] text-[#7e9ab5]">
                      {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'][inspectedTile.x]}
                      {inspectedTile.y + 1}
                    </span>
                  </div>

                  <p className="text-[11px] text-[#a7bfd4] leading-snug">
                    {getTileRuleHint(inspectedTile.terrain, inspectedTile.structureHp > 0, locale)}
                  </p>

                  {inspectedTile.remnantId && ANCIENT_REMNANTS[inspectedTile.remnantId] && (() => {
                    const rDef = ANCIENT_REMNANTS[inspectedTile.remnantId!];
                    const rMeta = RARITY_META[rDef.rarity];
                    return (
                      <div className={`pt-1.5 border-t ${rMeta.borderClass} space-y-0.5`}>
                        <div className={`flex items-center justify-between gap-1 text-[11px] font-bold ${rMeta.textClass}`}>
                          <span className="flex items-center gap-1 truncate">
                            <Gem className="w-3 h-3 shrink-0" />
                            <span className="truncate">{getRemnantName(rDef.id, locale)}</span>
                          </span>
                          <span className="text-[9px] font-mono-tab shrink-0">
                            {getRarityLabel(rDef.rarity, locale)}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[#e2eef8] leading-snug">
                          {getRemnantDesc(rDef.id, locale)}
                        </div>
                      </div>
                    );
                  })()}

                  {inspectedTile.spawnMarker && (
                    <div className="text-[11px] font-semibold text-[#5eead4]">
                      ▲ {t(locale, 'TILE_SPAWN')}
                    </div>
                  )}
                  {inspectedEnv && (
                    <div className="text-[11px] font-semibold text-[#38bdf8]">
                      {t(locale, `TILE_ENV_${inspectedEnv.kind}`)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
