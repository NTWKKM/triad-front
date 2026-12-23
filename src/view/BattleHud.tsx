import React, { useMemo, useState } from 'react';
import {
  BattleState,
  Locale,
  STATUS_ACID,
  STATUS_FIRE,
  STATUS_FROZEN,
  STATUS_SUBMERGED,
  STATUS_WEBBED,
  UnitState,
  Vec2i,
} from '../core/types';
import {
  ANCIENT_REMNANTS,
  ENEMY_DEFS,
  PLAYER_UNIT_DEFS,
  RARITY_META,
  RARITY_ORDER,
  WEAPONS,
  aggregateRemnantEffects,
  formatAggregatedSummary,
  getRarityLabel,
  getRemnantDesc,
  getRemnantName,
  getRemnantShort,
} from '../data/content';
import { canUnitUseWeapon, getTile, getUnitAt, resolveEnemyIntentImpact } from '../core/geometry';
import { t } from '../data/locales';
import {
  AlertTriangle,
  CheckCircle2,
  Gamepad2,
  Gem,
  Pause,
  RotateCcw,
  Settings,
  Shield,
  Target,
  Undo2,
  Volume2,
  VolumeX,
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
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onPause: () => void;
  onToggleLocale: () => void;
  onAdvanceTutorial: () => void;
}

export const BattleHud: React.FC<BattleHudProps> = ({
  state,
  missionNameKey,
  locale,
  selectedUnitId,
  activeMode,
  selectedWeaponIndex,
  hoveredTile,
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

  const livingEnemies = Object.values(state.units).filter((u) => u.team === 'ENEMY' && u.hp > 0);
  const remAgg = useMemo(
    () => aggregateRemnantEffects(state.activeRemnants ?? []),
    [state.activeRemnants]
  );
  const remSummary = useMemo(
    () => formatAggregatedSummary(remAgg, locale),
    [remAgg, locale]
  );

  // Group active remnants by ID (preserving stack count) sorted from Cosmic-God down to Common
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

  // Calculate exact Beacon Grid Integrity currently at risk (including Alpha + Endless scaling!)
  let beaconRisk = 0;
  const endlessDmgBonus = state.enemyDmgBonus ?? 0;
  for (const eid of state.enemyOrder) {
    const enemy = state.units[eid];
    if (!enemy || enemy.hp <= 0 || !enemy.intent) continue;
    const res = resolveEnemyIntentImpact(state, enemy);
    if (!res.weapon) continue;
    const alphaBonus = enemy.isAlpha ? 1 : 0;
    for (const p of res.affected) {
      const tile = getTile(state, p);
      if (tile && tile.structureHp > 0 && !tile.structureShield) {
        const dmg =
          p.x === res.impact?.x && p.y === res.impact?.y
            ? res.weapon.damage + alphaBonus + endlessDmgBonus
            : (res.weapon.aoeDamageNeighbors ?? 0);
        beaconRisk += Math.min(tile.structureHp, dmg);
      }
    }
  }

  const selectedUnit: UnitState | null = selectedUnitId ? state.units[selectedUnitId] ?? null : null;
  const inspectedTile = hoveredTile ? getTile(state, hoveredTile) : null;
  const inspectedUnit = hoveredTile ? getUnitAt(state, hoveredTile) : null;
  const inspectedEnv = inspectedTile
    ? state.envTelegraphs.find((e) => e.pos.x === inspectedTile.x && e.pos.y === inspectedTile.y)
    : null;

  const bonus = state.bonusObjective;
  const bonusProgress =
    bonus.kind === 'KILL_FOUR'
      ? ` (${Math.min(state.enemiesKilled, bonus.targetCount)}/${bonus.targetCount})`
      : bonus.kind === 'ENV_KILL'
      ? ` (${Math.min(state.envKills, bonus.targetCount)}/${bonus.targetCount})`
      : '';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 md:p-4">
      {/* === TOP PERIMETER HUD BAR === */}
      <div className="flex items-start justify-between gap-3">
        {/* Left: Beacon Grid Integrity, Turn Counter & Bonus Objective */}
        <div className="pointer-events-auto flex items-center gap-4 bg-[#081626]/95 border border-[#223e5b] px-4 py-2.5 shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
          {/* Beacon Grid Vitality Sockets */}
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-3 mb-1">
              <span className="text-[11px] font-semibold tracking-wider text-[#9cb4c9]">
                {t(locale, 'HUD_INTEGRITY')}
              </span>
              <span className="font-mono-tab text-xs font-bold text-[#fb923c]">
                {state.integrity}/{state.maxIntegrity}
              </span>
            </div>
            <div
              className="flex items-center gap-1"
              role="meter"
              aria-label="Beacon Grid Integrity"
              aria-valuenow={state.integrity}
              aria-valuemax={state.maxIntegrity}
            >
              {Array.from({ length: state.maxIntegrity }).map((_, idx) => {
                const isFilled = idx < state.integrity;
                const isThreatened = isFilled && idx >= state.integrity - beaconRisk;
                return (
                  <span
                    key={idx}
                    className={`w-3.5 h-5 border transition-colors ${
                      isThreatened
                        ? 'bg-[#ef4444] border-[#fca5a5]'
                        : isFilled
                        ? 'bg-[#f97316] border-[#fdba74]'
                        : 'bg-[#09131f] border-[#243d57]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="h-9 w-px bg-[#1d3650]" />

          {/* Turn Counter & Mission Status */}
          <div className="flex items-center gap-4">
            <div>
              <div className="text-[11px] font-semibold text-[#9cb4c9]">{t(locale, 'HUD_TURN')}</div>
              <div className="font-display text-2xl font-bold leading-none text-white tabular-nums">
                {state.turnNumber} <span className="text-sm text-[#7e9ab5]">/ {state.maxTurns}</span>
              </div>
            </div>
            <div className="hidden sm:block">
              <div className="flex items-center gap-2 text-xs font-bold text-[#e2eef8]">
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
              </div>
              <div className="flex items-center gap-2 text-xs mt-0.5">
                {beaconRisk > 0 ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-[#f87171]" />
                    <span className="text-[#fca5a5] font-semibold tabular-nums">
                      {t(locale, 'PREV_INTEGRITY_RISK')}: -{beaconRisk}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#2dd4bf]" />
                    <span className="text-[#5eead4] font-medium">{t(locale, 'PREV_SAFE')}</span>
                  </>
                )}
                {state.mode === 'ENDLESS' && ((state.enemyHpBonus ?? 0) > 0 || (state.enemyDmgBonus ?? 0) > 0) && (
                  <span className="font-mono-tab text-[11px] text-[#fbbf24]">
                    · +{state.enemyHpBonus ?? 0} HP / +{state.enemyDmgBonus ?? 0} DMG
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Secondary Bonus Objective Tracker */}
          <div className="hidden xl:flex items-center gap-2 pl-4 border-l border-[#1d3650]">
            {bonus.failed ? (
              <XCircle className="w-4 h-4 text-[#f87171] shrink-0" />
            ) : bonus.completed ? (
              <CheckCircle2 className="w-4 h-4 text-[#4ade80] shrink-0" />
            ) : (
              <Target className="w-4 h-4 text-[#fbbf24] shrink-0" />
            )}
            <div className="text-xs leading-tight">
              <div className="text-[10px] font-semibold text-[#9cb4c9]">
                {t(locale, 'BONUS_LABEL')}
              </div>
              <div
                className={`font-semibold ${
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

          {/* Active Ancient Remnants Toggle Button (Unlimited stacking) */}
          {state.activeRemnants && state.activeRemnants.length > 0 && (
            <button
              type="button"
              data-hud-remnants-toggle="true"
              onClick={() => setRemnantsOpen((o) => !o)}
              className="flex items-center gap-1.5 pl-3 border-l border-[#1d3650] text-left hover:opacity-90 cursor-pointer"
            >
              <Gem className="w-4 h-4 text-[#facc15] shrink-0" />
              <div className="text-xs leading-tight">
                <div className="text-[10px] font-semibold text-[#fcd34d]">
                  {t(locale, 'HUD_REMNANTS')}
                </div>
                <div className="font-mono-tab font-bold text-[#fef08a]">
                  {state.activeRemnants.length} {locale === 'th' ? 'ชิ้น' : 'Active'}
                </div>
              </div>
            </button>
          )}
        </div>

        {/* Right: Compact Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {gamepadConnected && (
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-2 bg-[#081626]/95 border border-[#2dd4bf]/60 text-[#5eead4] text-xs font-semibold">
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>{t(locale, 'HUD_CONTROLLER')}</span>
            </div>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLocale();
            }}
            className="h-10 px-3 bg-[#081626]/95 hover:bg-[#132b45] border border-[#223e5b] text-xs font-semibold text-[#dbe8f4] cursor-pointer"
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
            className="w-10 h-10 flex items-center justify-center bg-[#081626]/95 hover:bg-[#132b45] border border-[#223e5b] text-[#dbe8f4] cursor-pointer"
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
            className="w-10 h-10 flex items-center justify-center bg-[#081626]/95 hover:bg-[#132b45] border border-[#223e5b] text-[#dbe8f4] cursor-pointer"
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
            className="w-10 h-10 flex items-center justify-center bg-[#081626]/95 hover:bg-[#132b45] border border-[#223e5b] text-[#dbe8f4] cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* === MIDDLE FLOATING CORNERS: Remnants Drawer / Tutorial Tip (left) & Tile Inspector (right) === */}
      <div className="flex-1 flex items-start justify-between py-3 pointer-events-none">
        <div className="space-y-2 max-w-xs">
          {remnantsOpen && groupedActiveRemnants.length > 0 && (
            <div className="pointer-events-auto bg-[#081626]/95 border border-[#facc15]/70 p-3 shadow-2xl space-y-2 max-h-[340px] overflow-y-auto">
              <div className="flex items-center justify-between gap-2 border-b border-[#1d3650] pb-1.5">
                <span className="text-xs font-bold text-[#fef08a]">
                  {t(locale, 'HUD_REMNANTS')} ({state.activeRemnants.length} · {t(locale, 'REMNANT_UNLIMITED_BADGE')})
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
                <div className="text-[11px] font-mono-tab text-[#5eead4] leading-snug">
                  {remSummary.join(' · ')}
                </div>
              )}
              <div className="space-y-1.5">
                {groupedActiveRemnants.map(([rid, count]) => {
                  const def = ANCIENT_REMNANTS[rid];
                  if (!def) return null;
                  const meta = RARITY_META[def.rarity];
                  return (
                    <div
                      key={rid}
                      className={`p-1.5 border ${meta.bgClass} ${meta.borderClass} text-[11px]`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={`font-bold truncate ${meta.textClass}`}>
                          {getRemnantName(rid, locale)}
                          {count > 1 ? ` ×${count}` : ''}
                        </span>
                        <span className="text-[9px] font-mono-tab opacity-80 shrink-0">
                          {getRarityLabel(def.rarity, locale)}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#cbd5e1] mt-0.5">
                        {getRemnantShort(rid, locale)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tutorialStep !== null && (
            <div className="pointer-events-auto max-w-xs bg-[#091829]/95 border border-[#f97316] p-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.6)]">
              <div className="font-display text-base font-bold text-[#fb923c] mb-1">
                {t(locale, `TUT_STEP_${tutorialStep}_TITLE`)}
              </div>
              <p className="text-xs text-[#d6e4f0] leading-relaxed mb-3">
                {t(locale, `TUT_STEP_${tutorialStep}_BODY`)}
              </p>
              <button
                type="button"
                onClick={onAdvanceTutorial}
                className="px-3 py-1.5 text-xs font-bold bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] cursor-pointer"
              >
                {tutorialStep < 3 ? (locale === 'en' ? 'Next Tip' : 'ข้อถัดไป') : t(locale, 'TUT_GOT_IT')}
              </button>
            </div>
          )}
        </div>

        {/* Hovered Tile / Enemy Intent Inspector */}
        {inspectedTile && (
          <div className="hidden md:block bg-[#081626]/95 border border-[#213c57] px-3.5 py-2.5 w-64 text-xs shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
            {inspectedUnit ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span
                    className={`font-bold ${
                      inspectedUnit.team === 'PLAYER' ? 'text-[#fb923c]' : 'text-[#5eead4]'
                    }`}
                  >
                    {inspectedUnit.isAlpha ? '★ ' : ''}
                    {t(locale, inspectedUnit.nameKey)}
                  </span>
                  <span className="font-mono-tab text-[#e2eef8]">
                    HP {inspectedUnit.hp}/{inspectedUnit.maxHp}
                  </span>
                </div>
                {inspectedUnit.isAlpha && (
                  <div className="text-[10px] font-bold text-[#fbbf24]">{t(locale, 'HUD_ALPHA')}</div>
                )}
                <div className="text-[11px] text-[#9cb4c9]">
                  {inspectedUnit.team === 'PLAYER'
                    ? t(locale, PLAYER_UNIT_DEFS[inspectedUnit.defId]?.roleKey ?? '')
                    : t(locale, ENEMY_DEFS[inspectedUnit.defId]?.roleKey ?? '')}
                </div>
                {inspectedUnit.team === 'ENEMY' && inspectedUnit.intent && (
                  <div className="pt-1 border-t border-[#1d354f] text-[11px] text-[#fca5a5]">
                    {locale === 'en' ? 'Intent: ' : 'เล็งใช้: '}
                    {t(locale, WEAPONS[inspectedUnit.intent.weaponId]?.nameKey ?? '')} (
                    {(WEAPONS[inspectedUnit.intent.weaponId]?.damage ?? 0) +
                      (inspectedUnit.isAlpha ? 1 : 0) +
                      endlessDmgBonus}{' '}
                    DMG)
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <div className="font-semibold text-[#e2eef8]">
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
                </div>
                {inspectedTile.remnantId && ANCIENT_REMNANTS[inspectedTile.remnantId] && (() => {
                  const rDef = ANCIENT_REMNANTS[inspectedTile.remnantId!];
                  const rMeta = RARITY_META[rDef.rarity];
                  return (
                    <div className={`pt-1 border-t ${rMeta.borderClass} space-y-0.5`}>
                      <div className={`flex items-center justify-between gap-1 text-[11px] font-bold ${rMeta.textClass}`}>
                        <span className="flex items-center gap-1 truncate">
                          <Gem className="w-3 h-3 shrink-0" />
                          <span className="truncate">{getRemnantName(rDef.id, locale)}</span>
                        </span>
                        <span className="text-[9px] font-mono-tab shrink-0">
                          {getRarityLabel(rDef.rarity, locale)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#e2eef8] leading-snug">
                        {getRemnantDesc(rDef.id, locale)}
                      </div>
                      <div className="text-[10px] text-[#9cb4c9]">{t(locale, 'TILE_REMNANT')}</div>
                    </div>
                  );
                })()}
                {inspectedTile.spawnMarker && (
                  <div className="text-[11px] text-[#5eead4]">{t(locale, 'TILE_SPAWN')}</div>
                )}
                {inspectedEnv && (
                  <div className="text-[11px] text-[#38bdf8]">
                    {t(locale, `TILE_ENV_${inspectedEnv.kind}`)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* === BOTTOM UNIFIED TACTICAL DOCK === */}
      <div className="pointer-events-auto flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-2">
        {/* Squad Unit Cards */}
        <div className="flex items-stretch gap-1.5 shrink-0">
          {playerUnits.map((unit, idx) => {
            const def = PLAYER_UNIT_DEFS[unit.defId];
            const isSelected = unit.id === selectedUnitId;
            const disabled = unit.hp <= 0;
            const statusText = disabled
              ? t(locale, 'HUD_DISABLED')
              : unit.acted
              ? t(locale, 'HUD_DONE')
              : (unit.statuses & STATUS_WEBBED) !== 0
              ? t(locale, 'HUD_WEBBED')
              : (unit.statuses & STATUS_SUBMERGED) !== 0
              ? t(locale, 'HUD_SUBMERGED')
              : t(locale, 'HUD_ACT');

            return (
              <button
                key={unit.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelectUnit(unit.id)}
                className={`flex items-center gap-1.5 p-1.5 pr-2 w-[138px] xl:w-[150px] border text-left transition-colors cursor-pointer ${
                  disabled
                    ? 'bg-[#07111c]/85 border-[#1a2b3d] opacity-55 cursor-not-allowed'
                    : isSelected
                    ? 'bg-[#122a44] border-[#f97316] shadow-[0_0_0_1px_#f97316]'
                    : 'bg-[#081728]/95 border-[#203a56] hover:border-[#3c658f]'
                }`}
              >
                {def?.portraitPath && (
                  <div className="relative w-10 h-10 shrink-0 border border-[#2c4b6b] overflow-hidden">
                    <img
                      src={def.portraitPath}
                      alt={t(locale, unit.nameKey)}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-0 left-0 bg-[#07111e]/90 px-1 text-[10px] font-mono-tab font-bold text-[#fb923c]">
                      {idx + 1}
                    </span>
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-xs xl:text-sm font-bold text-white truncate">
                      {t(locale, unit.nameKey)}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <span className="font-mono-tab text-[9px] text-[#fbbf24]">L{unit.level}</span>
                      {unit.armor && <Shield className="w-2.5 h-2.5 text-[#fbbf24]" />}
                    </div>
                  </div>

                  {/* HP Pips */}
                  <div className="flex items-center gap-0.5 my-1">
                    {Array.from({ length: unit.maxHp }).map((_, hi) => (
                      <span
                        key={hi}
                        className={`h-1.5 flex-1 max-w-[12px] ${
                          hi < unit.hp ? 'bg-[#f97316]' : 'bg-[#15283d]'
                        }`}
                      />
                    ))}
                    <span className="font-mono-tab text-[10px] text-[#9cb4c9] ml-1">
                      {unit.hp}/{unit.maxHp}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 text-[10px] text-[#9cb4c9] truncate">
                    <span className={unit.acted ? 'text-[#64748b]' : 'text-[#5eead4]'}>
                      {statusText}
                    </span>
                    {(unit.statuses & STATUS_FIRE) !== 0 && (
                      <span className="text-[#fb923c] font-semibold">{t(locale, 'HUD_FIRE')}</span>
                    )}
                    {(unit.statuses & STATUS_ACID) !== 0 && (
                      <span className="text-[#a3e635] font-semibold">{t(locale, 'HUD_ACID')}</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Unit Weapons & Repair Panel */}
        {selectedUnit && selectedUnit.hp > 0 && (
          <div className="flex items-stretch gap-1 bg-[#081728]/95 border border-[#223e5b] p-1.5">
            <button
              type="button"
              disabled={
                selectedUnit.moved ||
                selectedUnit.acted ||
                (selectedUnit.statuses & (STATUS_WEBBED | STATUS_FROZEN)) !== 0
              }
              onClick={onSelectMoveMode}
              className={`px-2.5 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap ${
                activeMode === 'MOVE' && !selectedUnit.moved && !selectedUnit.acted
                  ? 'bg-[#0ea5e9] text-[#05101b] border-[#7dd3fc]'
                  : selectedUnit.moved || selectedUnit.acted
                  ? 'bg-[#091420] text-[#4b6278] border-[#182c42] cursor-not-allowed'
                  : 'bg-[#0f243a] text-[#dbe8f4] border-[#27486a] hover:border-[#38bdf8] cursor-pointer'
              }`}
            >
              {t(locale, 'HUD_MOVE')} (
              {selectedUnit.moveRange + (state.turnNumber === 1 ? remAgg.turn1MoveBonus : 0)})
            </button>

            {selectedUnit.weapons.map((slot, wIdx) => {
              const wpn = WEAPONS[slot.weaponId];
              const usable = canUnitUseWeapon(state, selectedUnit);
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
              return (
                <button
                  key={`${slot.weaponId}-${wIdx}`}
                  type="button"
                  disabled={!usable}
                  onClick={() => onSelectWeapon(wIdx)}
                  title={t(locale, wpn.descKey)}
                  className={`px-2 py-1.5 text-left border transition-colors min-w-[104px] ${
                    isSelectedWpn && usable
                      ? 'bg-[#f97316] text-[#07111e] border-[#fdba74]'
                      : !usable
                      ? 'bg-[#091420] text-[#4b6278] border-[#182c42] cursor-not-allowed'
                      : 'bg-[#0f243a] text-[#eef4f8] border-[#27486a] hover:border-[#fb923c] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 text-xs font-bold leading-tight whitespace-nowrap">
                    <span>{t(locale, wpn.nameKey)}</span>
                    <span className="font-mono-tab text-[10px] opacity-80">
                      [{wIdx === 0 ? 'Q' : 'E'}]
                    </span>
                  </div>
                  <div className="text-[10px] font-mono-tab opacity-90 mt-0.5 whitespace-nowrap">
                    {dmg > 0 ? `${dmg} DMG` : wpn.delivery === 'SWAP' ? 'SWAP' : 'UTIL'}
                    {wpn.dominoPush
                      ? ' · Domino'
                      : pushTotal > 0
                      ? ` · Push ${pushTotal}`
                      : pushTotal < 0
                      ? ` · Pull ${Math.abs(pushTotal)}`
                      : wpn.aoePushOutward
                      ? ' · AoE Push'
                      : ''}
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              disabled={selectedUnit.acted || (selectedUnit.statuses & STATUS_FROZEN) !== 0}
              onClick={onRepair}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap ${
                selectedUnit.acted || (selectedUnit.statuses & STATUS_FROZEN) !== 0
                  ? 'bg-[#091420] text-[#4b6278] border-[#182c42] cursor-not-allowed'
                  : 'bg-[#0f243a] hover:bg-[#14532d] text-[#86efac] border-[#22543d] cursor-pointer'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>{t(locale, 'BTN_REPAIR')}</span>
            </button>
          </div>
        )}

        {/* Turn Control Cluster */}
        <div className="flex items-stretch gap-1 bg-[#081728]/95 border border-[#223e5b] p-1 shrink-0">
          <button
            type="button"
            disabled={state.undoMoveStack.length === 0}
            onClick={onUndoMove}
            className={`flex items-center gap-1 px-2 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap ${
              state.undoMoveStack.length > 0
                ? 'bg-[#102740] hover:bg-[#1b3d63] text-[#e2eef8] border-[#2f5a84] cursor-pointer'
                : 'bg-[#091420] text-[#4b6278] border-[#182c42] cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>{t(locale, 'BTN_UNDO_MOVE')}</span>
          </button>

          <button
            type="button"
            disabled={state.resetTurnUsed || state.difficulty === 'IRONMAN'}
            onClick={onResetTurn}
            className={`flex items-center gap-1 px-2 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap ${
              !state.resetTurnUsed && state.difficulty !== 'IRONMAN'
                ? 'bg-[#102740] hover:bg-[#1b3d63] text-[#fcd34d] border-[#6b5320] cursor-pointer'
                : 'bg-[#091420] text-[#4b6278] border-[#182c42] cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {state.difficulty === 'IRONMAN'
                ? t(locale, 'HUD_IRONMAN_LOCK')
                : state.resetTurnUsed
                ? t(locale, 'HUD_RESET_USED')
                : t(locale, 'BTN_RESET_TURN')}
            </span>
          </button>

          <button
            type="button"
            onClick={onEndTurn}
            className="px-3 py-1.5 bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] font-bold text-xs tracking-wide transition-colors cursor-pointer whitespace-nowrap shadow-[0_4px_16px_rgba(249,115,22,0.3)]"
          >
            {t(locale, 'BTN_END_TURN')} [T]
          </button>
        </div>
      </div>

      {/* Subtle bottom hint line */}
      <div className="hidden xl:flex items-center justify-between text-[11px] text-[#7c98b3] mt-1 px-1">
        <span>{t(locale, 'HUD_HINT_LINE')}</span>
        <span className="font-mono-tab">
          {t(locale, 'HUD_ENEMIES')}: {livingEnemies.length} · Seed #{state.rngSeed}
        </span>
      </div>
    </div>
  );
};
