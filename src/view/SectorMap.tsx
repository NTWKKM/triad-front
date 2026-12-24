import React, { useMemo, useState } from 'react';
import {
  AncientRemnantId,
  CareerProfile,
  Locale,
  MissionNode,
  RemnantRarity,
  RunState,
  ThemeId,
} from '../core/types';
import { getEndlessWaveScaling } from '../core/run';
import {
  aggregateRemnantEffects,
  ALL_ANCIENT_REMNANT_IDS,
  ALL_PLAYER_UNIT_IDS,
  ANCIENT_REMNANTS,
  ARMORY_SHOP_WEAPONS,
  BIOMES,
  ENEMY_DEFS,
  formatAggregatedSummary,
  getRarityLabel,
  getRemnantDesc,
  getRemnantName,
  getRemnantShort,
  PLAYER_UNIT_DEFS,
  RARITY_META,
  RARITY_ORDER,
  SECTOR_RELICS,
  SECTOR_THEME_ORDER,
  SQUAD_DEFS,
  WEAPONS,
} from '../data/content';
import { t } from '../data/locales';
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Check,
  Coins,
  Cpu,
  Flame,
  Footprints,
  Gem,
  Heart,
  Infinity as InfinityIcon,
  Plus,
  RefreshCw,
  RotateCw,
  Shield,
  ShoppingBag,
  Skull,
  Sparkles,
  Unlock,
  Wrench,
} from 'lucide-react';

interface SectorMapProps {
  run: RunState;
  career: CareerProfile;
  locale: Locale;
  onSelectMission: (mission: MissionNode) => void;
  onUpgradeUnit: (
    unitIdx: number,
    kind: 'DMG' | 'PUSH' | 'HP' | 'MOVE',
    weaponSlotIdx?: number
  ) => void;
  onSwapSquadMember: (slotIdx: number, newUnitDefId: string) => void;
  onUnlockUnit: (unitId: string) => void;
  onBuyWeapon: (weaponId: string) => void;
  onEquipInventoryWeapon: (invIndex: number, unitIdx: number, slotIdx: number) => void;
  onSellInventoryWeapon: (invIndex: number) => void;
  onBuyRemnant: (remnantId: AncientRemnantId) => void;
  onSellRemnant: (remnantId: AncientRemnantId) => void;
  onRestockMarket: () => void;
  onBuyGridRepair: () => void;
  onBuyMaxGrid: () => void;
  onTradeCurrency: (dir: 'CORE_TO_SHARDS' | 'SHARDS_TO_CORE') => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onOpenCareer: () => void;
  onBackToTitle: () => void;
}

export const SectorMap: React.FC<SectorMapProps> = ({
  run,
  career,
  locale,
  onSelectMission,
  onUpgradeUnit,
  onSwapSquadMember,
  onUnlockUnit,
  onBuyWeapon,
  onEquipInventoryWeapon,
  onSellInventoryWeapon,
  onBuyRemnant,
  onSellRemnant,
  onRestockMarket,
  onBuyGridRepair,
  onBuyMaxGrid,
  onTradeCurrency,
  onSelectTheme,
  onOpenCareer,
  onBackToTitle,
}) => {
  const [armoryTab, setArmoryTab] = useState<'UPGRADES' | 'MARKET' | 'REMNANTS'>('UPGRADES');
  const [remnantFilter, setRemnantFilter] = useState<'ALL' | RemnantRarity>('ALL');
  const [swapOpenSlot, setSwapOpenSlot] = useState<number | null>(null);
  const [equipTargetUnit, setEquipTargetUnit] = useState<number>(0);

  const isEndless = run.mode === 'ENDLESS';
  const activeTheme = run.activeThemeId;
  const palette = BIOMES[activeTheme];
  const sectorMissions = isEndless
    ? run.missions
    : run.missions.filter((m) => m.themeId === activeTheme);
  const normalClearedInSector = sectorMissions.filter((m) => !m.isBoss && m.completed).length;
  const bossUnlocked = normalClearedInSector >= 2;
  const bossDef = ENEMY_DEFS[palette.bossDefId];
  const squadTitle =
    run.squadId === 'custom'
      ? t(locale, 'SQUAD_CUSTOM_NAME')
      : t(locale, SQUAD_DEFS[run.squadId].nameKey);

  const endlessScaling = useMemo(
    () => (isEndless ? getEndlessWaveScaling(run.endlessWave ?? 1, run.difficulty) : null),
    [isEndless, run.endlessWave, run.difficulty]
  );

  const diffBadge =
    run.difficulty === 'IRONMAN'
      ? 'text-[#f87171]'
      : run.difficulty === 'HARD'
      ? 'text-[#fbbf24]'
      : 'text-[#5eead4]';

  const ownedRemnants = run.ancientRemnants ?? [];
  const marketRemnants = run.marketRemnants ?? [];
  const inventory = run.inventoryWeapons ?? [];
  const rerollCost = run.marketRerollCost ?? 1;

  const remAgg = useMemo(() => aggregateRemnantEffects(ownedRemnants), [ownedRemnants]);
  const combinedSummary = useMemo(
    () => formatAggregatedSummary(remAgg, locale),
    [remAgg, locale]
  );

  const ownedCounts = useMemo(() => {
    const map = new Map<AncientRemnantId, number>();
    for (const rid of ownedRemnants) {
      map.set(rid, (map.get(rid) ?? 0) + 1);
    }
    return map;
  }, [ownedRemnants]);

  const groupedOwnedRemnants = useMemo(() => {
    const rarityRank = (r: RemnantRarity) => RARITY_ORDER.indexOf(r);
    return Array.from(ownedCounts.entries())
      .map(([rid, count]) => ({ rid, count, def: ANCIENT_REMNANTS[rid] }))
      .filter((item) => Boolean(item.def))
      .sort((a, b) => {
        const diff = rarityRank(b.def.rarity) - rarityRank(a.def.rarity);
        return diff !== 0 ? diff : a.rid.localeCompare(b.rid);
      });
  }, [ownedCounts]);

  const filteredOwnedRemnants = useMemo(() => {
    if (remnantFilter === 'ALL') return groupedOwnedRemnants;
    return groupedOwnedRemnants.filter((item) => item.def.rarity === remnantFilter);
  }, [groupedOwnedRemnants, remnantFilter]);

  const rarityCounts = useMemo(() => {
    const counts: Record<RemnantRarity, number> = {
      COMMON: 0,
      RARE: 0,
      EPIC: 0,
      LEGEND: 0,
      COSMIC_GOD: 0,
    };
    for (const rid of ownedRemnants) {
      const def = ANCIENT_REMNANTS[rid];
      if (def) counts[def.rarity]++;
    }
    return counts;
  }, [ownedRemnants]);

  const visibleIntegrityBars = Math.min(run.maxIntegrity, 12);

  return (
    <div className="w-full h-full flex flex-col bg-[#071320] text-[#eef4f8] overflow-hidden">
      {/* Top operation strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-[#0a1726] border-b-2 border-[#25425e] shrink-0 shadow-[0_4px_16px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onBackToTitle}
            className="itb-btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t(locale, 'BTN_TO_TITLE')}</span>
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-2xl font-extrabold tracking-wide leading-none text-white flex items-center gap-2">
                {isEndless && <InfinityIcon className="w-5 h-5 text-[#22d3ee]" />}
                <span>
                  {isEndless
                    ? `${t(locale, 'ENDLESS_TITLE')} · ${t(locale, 'ENDLESS_WAVE')} ${run.endlessWave}`
                    : t(locale, 'SECTOR_MAP_TITLE')}
                </span>
              </h1>
              {isEndless && endlessScaling?.isBossWave && (
                <span className="font-mono-tab text-xs font-bold uppercase text-[#f87171]">
                  · {t(locale, 'ENDLESS_BOSS_WAVE')}
                </span>
              )}
              <span className={`font-mono-tab text-xs font-bold uppercase ${diffBadge}`}>
                · {t(locale, `DIFF_${run.difficulty}`)}
              </span>
            </div>
            <p className="text-xs text-[#9cb4c9] mt-0.5 font-mono-tab">
              {isEndless && endlessScaling ? (
                <>
                  {squadTitle} · {t(locale, 'ENDLESS_THREAT')}: +{endlessScaling.enemyHpBonus} HP · +
                  {endlessScaling.enemyDmgBonus} DMG
                  {endlessScaling.enemyArmorChancePct > 0
                    ? ` · Armor ${endlessScaling.enemyArmorChancePct}%`
                    : ''}
                  {endlessScaling.enemyShieldChancePct > 0
                    ? ` · Shield ${endlessScaling.enemyShieldChancePct}%`
                    : ''}
                </>
              ) : (
                <>
                  {squadTitle} · {t(locale, 'STAT_SECTORS')}: {run.sectorsCleared}/3 ·{' '}
                  {t(locale, 'STAT_MISSIONS')}: {run.missionsCompleted}/15
                </>
              )}
            </p>
          </div>
        </div>

        {/* Run metrics: Integrity + Cores + Shards + Career */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#9cb4c9] hidden xl:inline">
              {t(locale, 'HUD_INTEGRITY')}
            </span>
            <div className="flex items-center gap-1" aria-label={`Beacon Grid ${run.integrity} of ${run.maxIntegrity}`}>
              {Array.from({ length: visibleIntegrityBars }).map((_, idx) => {
                const filledThreshold =
                  run.maxIntegrity > 12
                    ? Math.round((run.integrity / run.maxIntegrity) * visibleIntegrityBars)
                    : run.integrity;
                return (
                  <span
                    key={idx}
                    className={`w-3 h-4.5 ${
                      idx < filledThreshold ? 'itb-grid-cell-lit' : 'itb-grid-cell-empty'
                    }`}
                  />
                );
              })}
            </div>
            <span className="font-mono-tab text-sm font-bold text-[#fbbf24]">
              {run.integrity}/{run.maxIntegrity}
            </span>
          </div>

          <div className="flex items-center gap-1.5 pl-3 border-l border-[#1f3954]">
            <Cpu className="w-4 h-4 text-[#2dd4bf]" />
            <span className="text-xs text-[#9cb4c9] hidden xl:inline">{t(locale, 'HUD_CORES')}</span>
            <span data-run-cores={run.corePower} className="font-mono-tab text-base font-bold text-[#5eead4]">
              {run.corePower}
            </span>
          </div>

          <div className="flex items-center gap-1.5 pl-3 border-l border-[#1f3954]">
            <Coins className="w-4 h-4 text-[#fbbf24]" />
            <span className="text-xs text-[#9cb4c9] hidden xl:inline">{t(locale, 'SHARDS_LABEL')}</span>
            <span data-career-shards={career.salvageShards} className="font-mono-tab text-base font-bold text-[#fde047]">
              {career.salvageShards}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenCareer}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#10263d] hover:bg-[#173554] text-[#e2eef8] border border-[#254463] cursor-pointer"
          >
            <Award className="w-3.5 h-3.5 text-[#fbbf24]" />
            <span>{t(locale, 'BTN_CAREER')}</span>
          </button>
        </div>
      </div>

      {/* Main split: Tactical Chart (Left 7 cols) + Armory / Trade Market / Remnants (Right 5 cols) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left 7 cols */}
        <div className="lg:col-span-7 relative overflow-hidden bg-[#081726] border-r border-[#1c354f] p-4 flex flex-col gap-3">
          {/* Top Bar: Campaign 3-Sector Tabs OR Endless Wave Header */}
          {!isEndless ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 bg-[#0c1d30] p-1 border border-[#1f3a56]">
                {SECTOR_THEME_ORDER.map((tid) => {
                  const b = BIOMES[tid];
                  const active = activeTheme === tid;
                  const sMissions = run.missions.filter((m) => m.themeId === tid);
                  const clearedCount = sMissions.filter((m) => m.completed).length;
                  const bossDone = sMissions.some((m) => m.isBoss && m.completed);
                  return (
                    <button
                      key={tid}
                      type="button"
                      data-sector-tab={tid}
                      onClick={() => onSelectTheme(tid)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#f97316] text-[#07111e]'
                          : 'text-[#9cb4c9] hover:text-white hover:bg-[#132b45]'
                      }`}
                    >
                      <span>{t(locale, b.nameKey)}</span>
                      <span className="font-mono-tab opacity-85">({clearedCount}/5)</span>
                      {bossDone && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0c1d30] px-3 py-2 border border-[#1f3a56]">
              <div className="flex items-center gap-2 text-xs">
                <InfinityIcon className="w-4 h-4 text-[#22d3ee]" />
                <span className="font-display text-sm font-bold text-white uppercase tracking-wide">
                  {t(locale, 'ENDLESS_SELECT_CONTRACT')}
                </span>
              </div>
              {endlessScaling && (
                <div className="text-[11px] font-mono-tab text-[#9cb4c9]">
                  {t(locale, 'ENDLESS_WAVE')} {endlessScaling.wave} ·{' '}
                  <span className="text-[#fbbf24]">{endlessScaling.maxTurns} Turns</span> ·{' '}
                  <span className="text-[#f87171]">
                    {endlessScaling.initialEnemyCount}+ Threats · Alpha {endlessScaling.alphaChancePct}%
                  </span>{' '}
                  ·{' '}
                  <span className="text-[#22d3ee]">
                    +{endlessScaling.remnantsOnBoard} Field Remnant{endlessScaling.remnantsOnBoard > 1 ? 's' : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Active Sector Relics + Compact Ancient Remnants Strip */}
          {(run.sectorRelics.length > 0 || ownedRemnants.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#091522] border border-[#1d344e] px-2.5 py-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                {run.sectorRelics.map((rid) => (
                  <span
                    key={rid}
                    title={t(locale, SECTOR_RELICS[rid].descKey)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#86efac]"
                  >
                    <Sparkles className="w-3 h-3 text-[#4ade80]" />
                    {t(locale, SECTOR_RELICS[rid].nameKey)}
                  </span>
                ))}
                {groupedOwnedRemnants.slice(0, 5).map(({ rid, count, def }) => {
                  const meta = RARITY_META[def.rarity];
                  return (
                    <span
                      key={rid}
                      title={getRemnantDesc(rid, locale)}
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${meta.textClass}`}
                    >
                      <Gem className="w-3 h-3" style={{ color: meta.hex }} />
                      <span>{getRemnantName(rid, locale)}</span>
                      {count > 1 && <span className="font-mono-tab text-[10px]">×{count}</span>}
                    </span>
                  );
                })}
                {groupedOwnedRemnants.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setArmoryTab('REMNANTS')}
                    className="text-[11px] font-mono-tab font-bold text-[#fde047] hover:underline cursor-pointer"
                  >
                    +{groupedOwnedRemnants.length - 5} more ({ownedRemnants.length} total)
                  </button>
                )}
              </div>
              {ownedRemnants.length > 0 && (
                <button
                  type="button"
                  onClick={() => setArmoryTab('REMNANTS')}
                  className="text-[11px] font-mono-tab text-[#9cb4c9] hover:text-white shrink-0 cursor-pointer"
                >
                  {ownedRemnants.length} · {t(locale, 'REMNANT_UNLIMITED_BADGE')}
                </button>
              )}
            </div>
          )}

          {/* Tactical Chart (Campaign Map OR Endless 3-Biome Wave Selector) */}
          {!isEndless ? (
            <div
              className="relative flex-1 min-h-[300px] border border-[#1d3955] overflow-hidden"
              style={{
                background: `radial-gradient(circle at 50% 45%, ${palette.oceanShallow} 0%, ${palette.oceanDeep} 100%)`,
              }}
            >
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
                <path d="M 0 25 Q 35 15 60 32 T 100 22" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="0.35" />
                <path d="M 0 70 Q 40 82 70 62 T 100 75" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="0.35" />
                <ellipse cx="16" cy="66" rx="10" ry="7" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)" strokeWidth="0.35" />
                <ellipse cx="33" cy="28" rx="9" ry="6" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)" strokeWidth="0.35" />
                <ellipse cx="50" cy="70" rx="10" ry="6.5" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)" strokeWidth="0.35" />
                <ellipse cx="62" cy="27" rx="9" ry="6" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)" strokeWidth="0.35" />
                <ellipse cx="84" cy="50" rx="11" ry="9" fill="rgba(255,255,255,0.09)" stroke={palette.enemyAccent} strokeWidth="0.45" />
                {sectorMissions.slice(0, 4).map((m, idx) => {
                  const next = sectorMissions[idx + 1];
                  if (!next) return null;
                  return (
                    <line
                      key={m.id}
                      x1={m.mapX}
                      y1={m.mapY}
                      x2={next.mapX}
                      y2={next.mapY}
                      stroke={m.completed ? palette.enemyAccent : 'rgba(148,163,184,0.35)'}
                      strokeWidth="0.55"
                      strokeDasharray={m.completed ? 'none' : '1.5 1.5'}
                    />
                  );
                })}
              </svg>

              <div className="absolute top-3 left-4 pointer-events-none">
                <div className="font-display text-lg font-bold text-white tracking-wide">
                  {t(locale, palette.nameKey)}
                </div>
                <div className="text-xs text-[#b7cde0]">{t(locale, palette.subtitleKey)}</div>
              </div>

              {sectorMissions.map((mission) => {
                const locked = mission.isBoss && !bossUnlocked;
                const disabled = mission.completed || locked;
                return (
                  <div
                    key={mission.id}
                    style={{ left: `${mission.mapX}%`, top: `${mission.mapY}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-40 md:w-44"
                  >
                    <button
                      type="button"
                      data-mission-id={mission.id}
                      disabled={disabled}
                      onClick={() => onSelectMission(mission)}
                      className={`w-full text-left p-2.5 border-2 transition-transform ${
                        mission.completed
                          ? 'bg-[#0b232a]/92 border-[#14b8a6]/75 text-[#99f6e4] cursor-default'
                          : locked
                          ? 'bg-[#091421]/88 border-[#1e3247] text-[#64748b] cursor-not-allowed'
                          : mission.isBoss
                          ? 'bg-[#1a1324]/96 border-[#2dd4bf] hover:-translate-y-0.5 text-white cursor-pointer shadow-[0_5px_0_rgba(3,9,17,0.75)]'
                          : 'bg-[#0e2236]/96 border-[#f59e0b] hover:bg-[#15314d] hover:-translate-y-0.5 text-white cursor-pointer shadow-[0_5px_0_rgba(3,9,17,0.75)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <span className="font-display text-sm font-bold leading-tight truncate">
                          {t(locale, mission.nameKey)}
                        </span>
                        {mission.completed ? (
                          <Check className="w-3.5 h-3.5 text-[#2dd4bf] shrink-0" />
                        ) : mission.isBoss ? (
                          <Skull className="w-3.5 h-3.5 text-[#2dd4bf] shrink-0" />
                        ) : null}
                      </div>
                      <p className="text-[10px] text-[#a7bfd4] leading-snug line-clamp-2 mb-1.5">
                        {t(locale, mission.descKey)}
                      </p>
                      <div className="flex items-center justify-between text-[10px] font-mono-tab text-[#94a3b8]">
                        <span>+{mission.rewardCores} Core</span>
                        <span className="text-[#fde047]">+Remnant</span>
                      </div>
                      {(mission.isBoss || run.difficulty !== 'NORMAL') && !mission.completed && (
                        <div className="mt-1 text-[10px] font-mono-tab text-[#fca5a5]">
                          {t(locale, 'MAP_MUTATOR_WARN')}
                        </div>
                      )}
                      {mission.isBoss && locked && (
                        <div className="mt-1 text-[10px] text-[#f59e0b]">
                          {locale === 'en'
                            ? `Clear ${2 - normalClearedInSector} more`
                            : `ผ่านอีก ${2 - normalClearedInSector} ด่าน`}
                        </div>
                      )}
                    </button>
                  </div>
                );
              })}

              <div className="hidden md:flex items-center gap-3 absolute bottom-3 right-3 bg-[#071422]/95 border border-[#1f3b56] p-2 max-w-xs">
                <img
                  src={palette.bossPortrait}
                  alt={t(locale, bossDef.nameKey)}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 object-cover border border-[#14b8a6]/60 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#5eead4] truncate">
                    {t(locale, bossDef.nameKey)}
                  </div>
                  <div className="text-[10px] text-[#9cb4c9] truncate">
                    {t(locale, bossDef.roleKey)}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="relative flex-1 min-h-[300px] border border-[#1d3955] overflow-hidden p-4 flex flex-col justify-between gap-4"
              style={{
                background: 'radial-gradient(circle at 50% 35%, #122c44 0%, #071320 100%)',
              }}
            >
              <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-45" viewBox="0 0 100 100" preserveAspectRatio="none">
                <path d="M 0 30 Q 35 18 65 36 T 100 24" fill="none" stroke="rgba(34,211,238,0.2)" strokeWidth="0.35" />
                <path d="M 0 72 Q 40 84 70 64 T 100 76" fill="none" stroke="rgba(249,115,22,0.18)" strokeWidth="0.35" />
                <circle cx="50" cy="50" r="32" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="0.3" strokeDasharray="2 2" />
              </svg>

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-display text-2xl font-bold text-white tracking-wide">
                    {t(locale, 'ENDLESS_WAVE')} {run.endlessWave}
                    {endlessScaling?.isBossWave ? ` · ${t(locale, 'ENDLESS_BOSS_WAVE')}` : ''}
                  </div>
                  <div className="text-xs text-[#9cb4c9]">
                    {locale === 'en'
                      ? 'Clear any battlefield contract to advance to the next wave, claim salvage, and draft an Ancient Remnant.'
                      : 'เลือกสมรภูมิใดก็ได้เพื่อสู้เวฟนี้ ชนะเพื่อรับรางวัล คอร์ และเลือกติดตั้ง Ancient Remnant ฟรี 1 ชิ้น'}
                  </div>
                </div>
                <div className="text-right font-mono-tab text-xs text-[#cbd5e1]">
                  <div>
                    {t(locale, 'ENDLESS_BEST_WAVE')}: <span className="text-[#22d3ee] font-bold">{Math.max(career.bestEndlessWave ?? 0, run.endlessWave)}</span>
                  </div>
                  <div className="text-[11px] text-[#9cb4c9]">
                    {t(locale, 'STAT_KILLS')}: {run.totalEnemiesKilled}
                  </div>
                </div>
              </div>

              <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-3 my-auto">
                {sectorMissions.map((mission) => {
                  const biome = BIOMES[mission.themeId];
                  const mBoss = ENEMY_DEFS[biome.bossDefId];
                  return (
                    <button
                      key={mission.id}
                      type="button"
                      data-mission-id={mission.id}
                      onClick={() => onSelectMission(mission)}
                      className={`text-left p-3.5 border flex flex-col justify-between gap-3 transition-transform hover:-translate-y-0.5 cursor-pointer ${
                        mission.isBoss
                          ? 'bg-[#171226]/95 border-[#22d3ee] hover:bg-[#221938] shadow-[0_10px_28px_rgba(34,211,238,0.18)]'
                          : 'bg-[#0d2034]/95 border-[#f97316] hover:bg-[#14304c] shadow-[0_10px_24px_rgba(0,0,0,0.45)]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tab text-[10px] font-bold uppercase tracking-wider text-[#22d3ee]">
                            {t(locale, biome.nameKey)}
                          </span>
                          {mission.isBoss && <Skull className="w-4 h-4 text-[#f87171] shrink-0" />}
                        </div>
                        <div className="font-display text-lg font-bold text-white leading-tight">
                          {t(locale, mission.nameKey)}
                        </div>
                        <p className="text-[11px] text-[#a7bfd4] leading-snug line-clamp-2">
                          {t(locale, mission.descKey)}
                        </p>
                      </div>

                      {mission.isBoss && (
                        <div className="flex items-center gap-2 bg-[#0a1322] border border-[#2a4563] p-1.5">
                          <img
                            src={biome.bossPortrait}
                            alt={t(locale, mBoss.nameKey)}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 object-cover border border-[#f87171]/70 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-[#fca5a5] truncate">
                              {t(locale, mBoss.nameKey)}
                            </div>
                            <div className="text-[10px] text-[#9cb4c9] truncate">
                              {t(locale, 'ENDLESS_BOSS_WAVE')}
                            </div>
                          </div>
                        </div>
                      )}

                      {run.endlessWave >= 2 && (
                        <div className="text-[10px] font-mono-tab text-[#fca5a5]">
                          {t(locale, 'MAP_MUTATOR_WARN')}
                        </div>
                      )}

                      <div className="pt-2 border-t border-[#1e3954] flex items-center justify-between text-[11px] font-mono-tab">
                        <span className="text-[#5eead4]">+{mission.rewardCores} Cores</span>
                        <span className="text-[#fde047]">
                          +{endlessScaling?.remnantsOnBoard ?? 1} Field + 1 Vault
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="relative z-10 text-[11px] text-[#8fa9c2] flex flex-wrap items-center justify-between gap-2 border-t border-[#1a344e] pt-2">
                <span>
                  {locale === 'en'
                    ? 'Tip: Spend Cores on uncapped unit upgrades or buy/restock Ancient Remnants in the Trade Market.'
                    : 'เคล็ดลับ: ใช้คอร์อัพเกรดตัวละครแบบไม่จำกัด หรือซื้อ/รีสต็อก Ancient Remnants ในตลาดซื้อขายก่อนลุยเวฟต่อไป'}
                </span>
                <span className="font-mono-tab text-[#fbbf24]">
                  {locale === 'en' ? 'Boss every 3 waves' : 'บอสทุกๆ 3 เวฟ'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right 5 cols: 3-Tab Squad Hangar, Trade Market & Ancient Remnants */}
        <div className="lg:col-span-5 bg-[#0a1828] p-4 overflow-y-auto space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[#1c344d] pb-2.5">
            <div className="flex items-center gap-1 bg-[#07121e] p-1 border-2 border-[#233e59] w-full">
              <button
                type="button"
                data-armory-tab="UPGRADES"
                onClick={() => setArmoryTab('UPGRADES')}
                className={`flex-1 py-1.5 text-xs font-extrabold tracking-wide cursor-pointer transition-colors ${
                  armoryTab === 'UPGRADES'
                    ? 'bg-[#f59e0b] text-[#07101b]'
                    : 'text-[#9cb4c9] hover:text-white'
                }`}
              >
                {t(locale, 'ARMORY_TAB_UPGRADES')}
              </button>
              <button
                type="button"
                data-armory-tab="MARKET"
                onClick={() => setArmoryTab('MARKET')}
                className={`flex-1 flex items-center justify-center gap-1 py-1.5 text-xs font-extrabold tracking-wide cursor-pointer transition-colors ${
                  armoryTab === 'MARKET'
                    ? 'bg-[#2dd4bf] text-[#07101b]'
                    : 'text-[#9cb4c9] hover:text-white'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>{t(locale, 'ARMORY_TAB_MARKET')}</span>
              </button>
              <button
                type="button"
                data-armory-tab="REMNANTS"
                onClick={() => setArmoryTab('REMNANTS')}
                className={`flex-1 flex items-center justify-center gap-1 py-1.5 text-xs font-extrabold tracking-wide cursor-pointer transition-colors ${
                  armoryTab === 'REMNANTS'
                    ? 'bg-[#facc15] text-[#07101b]'
                    : 'text-[#9cb4c9] hover:text-white'
                }`}
              >
                <Gem className="w-3.5 h-3.5" />
                <span>
                  {t(locale, 'HUD_REMNANTS')} ({ownedRemnants.length})
                </span>
              </button>
            </div>
          </div>

          {/* === TAB 1: SQUAD UPGRADES & HULL SWAP === */}
          {armoryTab === 'UPGRADES' && (
            <div className="space-y-2.5">
              {isEndless && (
                <div className="flex items-center justify-between bg-[#0d2236] border border-[#22d3ee]/50 px-3 py-1.5 text-xs">
                  <span className="font-semibold text-[#67e8f9]">{t(locale, 'UPGRADE_UNCAPPED_NOTE')}</span>
                  <span className="font-mono-tab text-[11px] text-[#9cb4c9]">1 Core / Upgrade</span>
                </div>
              )}

              {run.squad.map((sq, idx) => {
                const def = PLAYER_UNIT_DEFS[sq.defId] ?? PLAYER_UNIT_DEFS.aegis_ram;
                const primarySlot = sq.weapons[0];
                const primaryWpn = WEAPONS[primarySlot.weaponId];
                const secondarySlot = sq.weapons[1];
                const secondaryWpn = secondarySlot ? WEAPONS[secondarySlot.weaponId] : null;

                const canUpgradeDmg =
                  run.corePower >= 1 &&
                  primaryWpn.damage > 0 &&
                  (isEndless || primarySlot.upgradedDmg < 2);
                const canUpgradePush =
                  run.corePower >= 1 &&
                  primaryWpn.pushDistance !== 0 &&
                  Math.abs(primarySlot.upgradedPush) < (isEndless ? 3 : 1);
                const canUpgradeHp =
                  run.corePower >= 1 && (isEndless || sq.maxHp < def.maxHp + 3);
                const canUpgradeMove =
                  run.corePower >= 1 && sq.moveRange < (isEndless ? 8 : def.moveRange + 2);

                const canUpgradeSecDmg =
                  Boolean(secondarySlot && secondaryWpn) &&
                  run.corePower >= 1 &&
                  (secondaryWpn?.damage ?? 0) > 0 &&
                  (isEndless || (secondarySlot?.upgradedDmg ?? 0) < 2);
                const canUpgradeSecPush =
                  Boolean(secondarySlot && secondaryWpn) &&
                  run.corePower >= 1 &&
                  (secondaryWpn?.pushDistance ?? 0) !== 0 &&
                  Math.abs(secondarySlot?.upgradedPush ?? 0) < (isEndless ? 3 : 1);

                const isSwapOpen = swapOpenSlot === idx;
                const activeUnitIds = run.squad.map((u) => u.defId);

                return (
                  <div
                    key={`${sq.defId}-${idx}`}
                    className="bg-[#0e2034] border border-[#1f3a56] p-3 space-y-2"
                  >
                    <div className="flex items-center gap-2.5">
                      {def.portraitPath && (
                        <img
                          src={def.portraitPath}
                          alt={t(locale, def.nameKey)}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 object-cover border border-[#f97316]/60 shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-display text-base font-bold text-white leading-tight truncate">
                            {t(locale, def.nameKey)}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono-tab text-[11px] font-bold text-[#fbbf24]">
                              Lv.{sq.level} ({sq.xp} XP)
                            </span>
                            <button
                              type="button"
                              onClick={() => setSwapOpenSlot(isSwapOpen ? null : idx)}
                              className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-[#132b45] hover:bg-[#1d3f63] text-[#7dd3fc] border border-[#2b527a] cursor-pointer"
                            >
                              <RefreshCw className="w-2.5 h-2.5" />
                              <span>{t(locale, 'ROSTER_SWAP_UNIT')}</span>
                            </button>
                          </div>
                        </div>
                        <div className="text-[11px] text-[#9cb4c9] truncate">{t(locale, def.roleKey)}</div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] font-mono-tab text-[#cbd5e1]">
                          <span>
                            HP {sq.maxHp}
                            {remAgg.maxHpBonus > 0 ? ` (+${remAgg.maxHpBonus})` : ''}
                          </span>
                          <span>·</span>
                          <span>
                            {t(locale, 'HUD_MOVE')} {sq.moveRange}
                            {remAgg.moveRangeBonus > 0 ? ` (+${remAgg.moveRangeBonus})` : ''}
                          </span>
                          {(sq.armor || remAgg.grantArmor) && (
                            <span className="text-[#fbbf24] inline-flex items-center gap-0.5">
                              · <Shield className="w-3 h-3" /> {t(locale, 'HUD_ARMOR')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Inline Swap Roster Picker */}
                    {isSwapOpen && (
                      <div className="bg-[#07121e] border border-[#284b6e] p-2 space-y-1.5">
                        <div className="text-[10px] text-[#9cb4c9]">{t(locale, 'ROSTER_SWAP_HINT')}</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {ALL_PLAYER_UNIT_IDS.filter((uid) => !activeUnitIds.includes(uid)).map(
                            (uid) => {
                              const cand = PLAYER_UNIT_DEFS[uid];
                              const unlocked = career.unlockedUnitIds.includes(uid);
                              const unlockCost = cand.unlockCost ?? 0;
                              const canBuy = career.salvageShards >= unlockCost;
                              return unlocked ? (
                                <button
                                  key={uid}
                                  type="button"
                                  onClick={() => {
                                    onSwapSquadMember(idx, uid);
                                    setSwapOpenSlot(null);
                                  }}
                                  className="px-2 py-1 text-left text-[11px] font-semibold bg-[#102740] hover:bg-[#f97316] hover:text-[#07111e] text-white border border-[#2a4f75] cursor-pointer truncate"
                                >
                                  {t(locale, cand.nameKey)}
                                </button>
                              ) : (
                                <button
                                  key={uid}
                                  type="button"
                                  disabled={!canBuy}
                                  onClick={() => onUnlockUnit(uid)}
                                  className={`flex items-center justify-between px-2 py-1 text-[10px] font-semibold border truncate ${
                                    canBuy
                                      ? 'bg-[#211a0c] hover:bg-[#f59e0b] hover:text-[#07111e] text-[#fde047] border-[#f59e0b]/70 cursor-pointer'
                                      : 'bg-[#09131f] text-[#53687e] border-[#18293b] cursor-not-allowed'
                                  }`}
                                >
                                  <span className="truncate">{t(locale, cand.nameKey)}</span>
                                  <span className="inline-flex items-center gap-0.5 shrink-0 ml-1">
                                    <Unlock className="w-2.5 h-2.5" />
                                    {cand.unlockCost}
                                  </span>
                                </button>
                              );
                            }
                          )}
                        </div>
                      </div>
                    )}

                    {/* Equipped Weapons + 4 Core upgrade buttons */}
                    <div className="pt-2 border-t border-[#1b344d] space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-[#fb923c] truncate">
                          [Q] {t(locale, primaryWpn.nameKey)}
                        </span>
                        <span className="font-mono-tab text-[11px] text-[#cbd5e1] shrink-0">
                          {primaryWpn.damage + primarySlot.upgradedDmg}
                          {remAgg.flatWeaponDmg > 0 ? `+${remAgg.flatWeaponDmg}` : ''} DMG
                          {primarySlot.upgradedPush !== 0
                            ? ` · Push +${Math.abs(primarySlot.upgradedPush)}`
                            : ''}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        <button
                          type="button"
                          data-upgrade-unit={`${idx}-DMG`}
                          disabled={!canUpgradeDmg}
                          onClick={() => onUpgradeUnit(idx, 'DMG', 0)}
                          className={`flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10px] font-semibold border transition-colors ${
                            canUpgradeDmg
                              ? 'bg-[#17324e] hover:bg-[#f97316] hover:text-[#07111e] text-[#e2eef8] border-[#2d557a] cursor-pointer'
                              : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                          }`}
                        >
                          <Flame className="w-3 h-3 shrink-0" />
                          <span>+DMG</span>
                        </button>

                        <button
                          type="button"
                          data-upgrade-unit={`${idx}-PUSH`}
                          disabled={!canUpgradePush}
                          onClick={() => onUpgradeUnit(idx, 'PUSH', 0)}
                          className={`flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10px] font-semibold border transition-colors ${
                            canUpgradePush
                              ? 'bg-[#17324e] hover:bg-[#2dd4bf] hover:text-[#07111e] text-[#e2eef8] border-[#2d557a] cursor-pointer'
                              : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                          }`}
                        >
                          <Wrench className="w-3 h-3 shrink-0" />
                          <span>+Push</span>
                        </button>

                        <button
                          type="button"
                          data-upgrade-unit={`${idx}-HP`}
                          disabled={!canUpgradeHp}
                          onClick={() => onUpgradeUnit(idx, 'HP')}
                          className={`flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10px] font-semibold border transition-colors ${
                            canUpgradeHp
                              ? 'bg-[#17324e] hover:bg-[#4ade80] hover:text-[#07111e] text-[#e2eef8] border-[#2d557a] cursor-pointer'
                              : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                          }`}
                        >
                          <Heart className="w-3 h-3 shrink-0" />
                          <span>+HP</span>
                        </button>

                        <button
                          type="button"
                          data-upgrade-unit={`${idx}-MOVE`}
                          disabled={!canUpgradeMove}
                          onClick={() => onUpgradeUnit(idx, 'MOVE')}
                          className={`flex items-center justify-center gap-0.5 py-1.5 px-1 text-[10px] font-semibold border transition-colors ${
                            canUpgradeMove
                              ? 'bg-[#17324e] hover:bg-[#38bdf8] hover:text-[#07111e] text-[#e2eef8] border-[#2d557a] cursor-pointer'
                              : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                          }`}
                        >
                          <Footprints className="w-3 h-3 shrink-0" />
                          <span>+MV</span>
                        </button>
                      </div>

                      {secondarySlot && secondaryWpn && (
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#162d45] text-[11px]">
                          <span className="text-[#7dd3fc] truncate">
                            [E] {t(locale, secondaryWpn.nameKey)} ({secondaryWpn.damage + secondarySlot.upgradedDmg} DMG)
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {secondaryWpn.damage > 0 && (
                              <button
                                type="button"
                                disabled={!canUpgradeSecDmg}
                                onClick={() => onUpgradeUnit(idx, 'DMG', 1)}
                                className={`px-1.5 py-0.5 text-[10px] font-semibold border ${
                                  canUpgradeSecDmg
                                    ? 'bg-[#17324e] hover:bg-[#f97316] hover:text-[#07111e] text-[#e2eef8] border-[#2d557a] cursor-pointer'
                                    : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                                }`}
                              >
                                [E] +DMG
                              </button>
                            )}
                            {secondaryWpn.pushDistance !== 0 && (
                              <button
                                type="button"
                                disabled={!canUpgradeSecPush}
                                onClick={() => onUpgradeUnit(idx, 'PUSH', 1)}
                                className={`px-1.5 py-0.5 text-[10px] font-semibold border ${
                                  canUpgradeSecPush
                                    ? 'bg-[#17324e] hover:bg-[#2dd4bf] hover:text-[#07111e] text-[#e2eef8] border-[#2d557a] cursor-pointer'
                                    : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                                }`}
                              >
                                [E] +Push
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* === TAB 2: BUY / SELL TRADE MARKET === */}
          {armoryTab === 'MARKET' && (
            <div className="space-y-3">
              {/* 1. Services & Currency Exchange */}
              <div className="bg-[#0e2034] border border-[#1f3a56] p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#7dd3fc] uppercase tracking-wider">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>{t(locale, 'MARKET_SERVICES')}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-market-repair="true"
                    disabled={run.corePower < 2 || run.integrity >= run.maxIntegrity}
                    onClick={onBuyGridRepair}
                    className={`py-1.5 px-2 text-[11px] font-semibold border ${
                      run.corePower >= 2 && run.integrity < run.maxIntegrity
                        ? 'bg-[#133229] hover:bg-[#22c55e] hover:text-[#07111e] text-[#86efac] border-[#2dd4bf]/60 cursor-pointer'
                        : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                    }`}
                  >
                    {t(locale, 'MARKET_REPAIR_GRID_BTN')}
                  </button>
                  <button
                    type="button"
                    data-market-expand-grid="true"
                    disabled={run.corePower < 3}
                    onClick={onBuyMaxGrid}
                    className={`py-1.5 px-2 text-[11px] font-semibold border flex items-center justify-center gap-1 ${
                      run.corePower >= 3
                        ? 'bg-[#142a40] hover:bg-[#38bdf8] hover:text-[#07111e] text-[#bae6fd] border-[#38bdf8]/60 cursor-pointer'
                        : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                    }`}
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t(locale, 'MARKET_EXPAND_GRID_BTN')}</span>
                  </button>
                  <button
                    type="button"
                    data-trade="CORE_TO_SHARDS"
                    disabled={run.corePower < 1}
                    onClick={() => onTradeCurrency('CORE_TO_SHARDS')}
                    className={`py-1.5 px-2 text-[11px] font-semibold border ${
                      run.corePower >= 1
                        ? 'bg-[#211a0c] hover:bg-[#f59e0b] hover:text-[#07111e] text-[#fde047] border-[#f59e0b]/70 cursor-pointer'
                        : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                    }`}
                  >
                    {t(locale, 'MARKET_CORE_TO_SHARDS')}
                  </button>
                  <button
                    type="button"
                    data-trade="SHARDS_TO_CORE"
                    disabled={career.salvageShards < 50}
                    onClick={() => onTradeCurrency('SHARDS_TO_CORE')}
                    className={`py-1.5 px-2 text-[11px] font-semibold border ${
                      career.salvageShards >= 50
                        ? 'bg-[#0e2a38] hover:bg-[#2dd4bf] hover:text-[#07111e] text-[#5eead4] border-[#2dd4bf]/70 cursor-pointer'
                        : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                    }`}
                  >
                    {t(locale, 'MARKET_SHARDS_TO_CORE')}
                  </button>
                </div>
              </div>

              {/* 2. Ancient Remnant Trader (6 Tiered Offers + Restock) */}
              <div className="bg-[#121c27] border border-[#f59e0b]/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#facc15] uppercase tracking-wider">
                    <Gem className="w-3.5 h-3.5" />
                    <span>{t(locale, 'MARKET_REMNANT_TRADER')}</span>
                  </div>
                  <button
                    type="button"
                    data-market-restock="true"
                    disabled={run.corePower < rerollCost}
                    onClick={onRestockMarket}
                    className={`flex items-center gap-1 px-2 py-1 text-[10px] font-bold border ${
                      run.corePower >= rerollCost
                        ? 'bg-[#17324e] hover:bg-[#22d3ee] hover:text-[#07111e] text-[#bae6fd] border-[#22d3ee]/60 cursor-pointer'
                        : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                    }`}
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>
                      {t(locale, 'MARKET_RESTOCK_BTN')} ({rerollCost}C)
                    </span>
                  </button>
                </div>
                {marketRemnants.length === 0 ? (
                  <div className="text-[11px] text-[#9cb4c9]">
                    {locale === 'en'
                      ? 'Stock cleared. Use Restock Market to roll 6 fresh Ancient Remnants.'
                      : 'สินค้าหมดชั้นแล้ว กดรีสต็อกตลาดเพื่อสุ่ม Ancient Remnants ใหม่ 6 ชิ้น'}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {marketRemnants.map((rid, mIdx) => {
                      const def = ANCIENT_REMNANTS[rid];
                      if (!def) return null;
                      const meta = RARITY_META[def.rarity];
                      const canAfford = run.corePower >= def.buyCostCores;
                      const alreadyOwnedCount = ownedCounts.get(rid) ?? 0;
                      return (
                        <div
                          key={`${rid}-${mIdx}`}
                          className={`p-2.5 flex items-start justify-between gap-2.5 border ${meta.bgClass} ${meta.borderClass}`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="font-mono-tab text-[10px] font-bold uppercase tracking-wider"
                                style={{ color: meta.hex }}
                              >
                                {getRarityLabel(def.rarity, locale)}
                              </span>
                              <span className="text-[#4b6278]">·</span>
                              <span className="text-xs font-bold text-white">
                                {getRemnantName(rid, locale)}
                              </span>
                              {alreadyOwnedCount > 0 && (
                                <span className="font-mono-tab text-[10px] text-[#fde047]">
                                  (×{alreadyOwnedCount})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#cbd5e1] leading-snug mt-0.5">
                              {getRemnantDesc(rid, locale)}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-buy-remnant={rid}
                            disabled={!canAfford}
                            onClick={() => onBuyRemnant(rid)}
                            className={`shrink-0 px-2.5 py-1.5 text-[11px] font-bold border whitespace-nowrap ${
                              canAfford
                                ? 'bg-[#facc15] hover:bg-[#fde047] text-[#07111e] border-[#fef08a] cursor-pointer'
                                : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                            }`}
                          >
                            {t(locale, 'MARKET_BUY_REMNANT')} ({def.buyCostCores}C)
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Cargo Bay Inventory (Equip or Sell) */}
              <div className="bg-[#0e2034] border border-[#1f3a56] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#fb923c] uppercase tracking-wider">
                    {t(locale, 'MARKET_INVENTORY')} ({inventory.length})
                  </span>
                  <div className="flex items-center gap-1">
                    {run.squad.map((sq, uIdx) => (
                      <button
                        key={sq.defId}
                        type="button"
                        onClick={() => setEquipTargetUnit(uIdx)}
                        className={`px-1.5 py-0.5 text-[10px] font-semibold border cursor-pointer ${
                          equipTargetUnit === uIdx
                            ? 'bg-[#f97316] text-[#07111e] border-[#fdba74]'
                            : 'bg-[#081320] text-[#9cb4c9] border-[#1f3954]'
                        }`}
                      >
                        #{uIdx + 1}
                      </button>
                    ))}
                  </div>
                </div>
                {inventory.length === 0 ? (
                  <div className="text-[11px] text-[#8fa9c2]">{t(locale, 'MARKET_INVENTORY_EMPTY')}</div>
                ) : (
                  <div className="space-y-1.5">
                    {inventory.map((wid, invIdx) => {
                      const wpn = WEAPONS[wid];
                      if (!wpn) return null;
                      return (
                        <div
                          key={`${wid}-${invIdx}`}
                          className="bg-[#091522] border border-[#244261] p-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {t(locale, wpn.nameKey)}
                            </div>
                            <div className="text-[10px] text-[#9cb4c9] truncate">
                              {t(locale, wpn.descKey)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onEquipInventoryWeapon(invIdx, equipTargetUnit, 1)}
                              className="px-2 py-1 text-[10px] font-bold bg-[#17324e] hover:bg-[#f97316] hover:text-[#07111e] text-[#e2eef8] border border-[#2d557a] cursor-pointer"
                            >
                              {t(locale, 'MARKET_EQUIP_SLOT')} [E]
                            </button>
                            <button
                              type="button"
                              data-sell-weapon={invIdx}
                              onClick={() => onSellInventoryWeapon(invIdx)}
                              className="px-2 py-1 text-[10px] font-bold bg-[#211a0c] hover:bg-[#f59e0b] hover:text-[#07111e] text-[#fde047] border border-[#f59e0b]/70 cursor-pointer"
                            >
                              {t(locale, 'MARKET_SELL_REMNANT')} (+1C/+15S)
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Buy Weapons Catalog */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-[#9cb4c9] uppercase tracking-wider">
                  {t(locale, 'MARKET_BUY_WEAPONS')}
                </div>
                {ARMORY_SHOP_WEAPONS.map((wid) => {
                  const wpn = WEAPONS[wid];
                  const cost = wpn.shopCost ?? 2;
                  const canAfford = run.corePower >= cost;
                  return (
                    <div
                      key={wid}
                      className="bg-[#0e2034] border border-[#1f3a56] p-2.5 flex items-start justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white leading-tight">
                          {t(locale, wpn.nameKey)}
                        </div>
                        <p className="text-[11px] text-[#9cb4c9] mt-0.5 leading-snug">
                          {t(locale, wpn.descKey)}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-buy-weapon={wid}
                        disabled={!canAfford}
                        onClick={() => onBuyWeapon(wid)}
                        className={`shrink-0 px-2.5 py-1.5 text-[11px] font-bold border whitespace-nowrap ${
                          canAfford
                            ? 'bg-[#2dd4bf] hover:bg-[#5eead4] text-[#07111e] border-[#99f6e4] cursor-pointer'
                            : 'bg-[#091522] text-[#4d647a] border-[#16283b] cursor-not-allowed'
                        }`}
                      >
                        {t(locale, 'MARKET_BUY_REMNANT')} ({cost} Core)
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* === TAB 3: UNLIMITED ACTIVE ANCIENT REMNANTS === */}
          {armoryTab === 'REMNANTS' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0e2034] border border-[#1f3a56] px-3 py-2 text-xs">
                <span className="font-mono-tab font-bold text-[#67e8f9]">
                  {t(locale, 'REMNANT_UNLIMITED_BADGE')}: {ownedRemnants.length}
                </span>
                <span className="font-mono-tab font-bold text-[#facc15]">
                  {t(locale, 'CODEX_REMNANTS')}: {career.discoveredRemnants.length} / {ALL_ANCIENT_REMNANT_IDS.length}
                </span>
              </div>

              {/* Combined Active Buffs Summary */}
              {combinedSummary.length > 0 && (
                <div className="bg-[#091522] border border-[#22d3ee]/40 p-2.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#67e8f9]">
                    {t(locale, 'REMNANT_COMBINED_BUFFS')}
                  </div>
                  <div className="text-xs font-mono-tab text-[#e2eef8] leading-relaxed">
                    {combinedSummary.join(' · ')}
                  </div>
                </div>
              )}

              {/* Rarity Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRemnantFilter('ALL')}
                  className={`px-2 py-1 text-[10px] font-bold border cursor-pointer ${
                    remnantFilter === 'ALL'
                      ? 'bg-[#f97316] text-[#07111e] border-[#fdba74]'
                      : 'bg-[#091522] text-[#9cb4c9] border-[#1f3954] hover:text-white'
                  }`}
                >
                  {t(locale, 'REMNANT_FILTER_ALL')} ({ownedRemnants.length})
                </button>
                {[...RARITY_ORDER].reverse().map((r) => {
                  const meta = RARITY_META[r];
                  const active = remnantFilter === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRemnantFilter(r)}
                      className={`px-2 py-1 text-[10px] font-bold border cursor-pointer ${
                        active
                          ? `${meta.bgClass} ${meta.textClass} ${meta.borderClass}`
                          : 'bg-[#091522] text-[#9cb4c9] border-[#1f3954] hover:text-white'
                      }`}
                    >
                      {getRarityLabel(r, locale)} ({rarityCounts[r]})
                    </button>
                  );
                })}
              </div>

              {filteredOwnedRemnants.length === 0 ? (
                <div className="bg-[#0e2034] border border-[#1f3a56] p-4 text-center space-y-2">
                  <Gem className="w-7 h-7 text-[#facc15] mx-auto opacity-75" />
                  <p className="text-xs text-[#9cb4c9] leading-relaxed">
                    {ownedRemnants.length === 0
                      ? locale === 'en'
                        ? 'Collect glowing Ancient Remnants on battlefields, draft them after Endless waves, or buy them in the Trade Market. You can equip unlimited remnants until the run ends!'
                        : 'เก็บ Ancient Remnants บนสนามรบ เลือกรับหลังจบเวฟ Endless หรือซื้อจากตลาดซื้อขาย สามารถใส่ซ้อนกันได้ไม่จำกัดจำนวนชิ้นจนกว่าเกมจะจบ!'
                      : locale === 'en'
                      ? 'No equipped remnants in this rarity tier yet.'
                      : 'ยังไม่มีวัตถุโบราณในระดับความหายากนี้'}
                  </p>
                </div>
              ) : (
                filteredOwnedRemnants.map(({ rid, count, def }) => {
                  const meta = RARITY_META[def.rarity];
                  return (
                    <div
                      key={rid}
                      className={`p-3 flex items-start justify-between gap-3 border ${meta.bgClass} ${meta.borderClass}`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Gem className="w-3.5 h-3.5 shrink-0" style={{ color: meta.hex }} />
                          <span
                            className="font-mono-tab text-[10px] font-bold uppercase tracking-wider"
                            style={{ color: meta.hex }}
                          >
                            {getRarityLabel(def.rarity, locale)}
                          </span>
                          <span className="text-[#4b6278]">·</span>
                          <span className={`font-display text-base font-bold ${meta.textClass}`}>
                            {getRemnantName(rid, locale)}
                          </span>
                          {count > 1 && (
                            <span className="font-mono-tab text-xs font-bold text-[#fde047]">
                              ×{count}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#e2eef8] leading-snug">
                          {getRemnantDesc(rid, locale)}
                        </p>
                        <div className="text-[10px] font-mono-tab text-[#9cb4c9]">
                          {getRemnantShort(rid, locale)}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-sell-remnant={rid}
                        onClick={() => onSellRemnant(rid)}
                        className="shrink-0 px-2.5 py-1.5 text-[11px] font-bold bg-[#211a0c] hover:bg-[#f59e0b] hover:text-[#07111e] text-[#fde047] border border-[#f59e0b]/70 cursor-pointer whitespace-nowrap"
                      >
                        {t(locale, 'MARKET_SELL_REMNANT')} (+{def.sellCores}C / +{def.sellShards}S)
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
