import React, { useMemo, useState } from 'react';
import {
  AncientRemnantId,
  CareerProfile,
  Difficulty,
  GameMode,
  Locale,
  MissionNode,
  RemnantRarity,
  RunState,
  SectorRelicId,
  SquadId,
  ThemeId,
} from '../core/types';
import { AudioSettings } from '../audio/AudioEngine';
import {
  ACHIEVEMENTS,
  ALL_ANCIENT_REMNANT_IDS,
  ALL_PLAYER_UNIT_IDS,
  ANCIENT_REMNANTS,
  BIOMES,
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
  Award,
  Check,
  Coins,
  Cpu,
  Gem,
  Infinity as InfinityIcon,
  Lock,
  Play,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';

export interface UiSettings {
  animSpeed: number;
  textScale: number;
  highContrast: boolean;
}

interface NewOperationModalProps {
  locale: Locale;
  career: CareerProfile;
  onUnlockUnit: (unitId: string) => void;
  onLaunch: (opts: {
    squadId: SquadId;
    customUnitIds: string[];
    difficulty: Difficulty;
    startThemeId: ThemeId;
    mode: GameMode;
  }) => void;
  onClose: () => void;
}

export const NewOperationModal: React.FC<NewOperationModalProps> = ({
  locale,
  career,
  onUnlockUnit,
  onLaunch,
  onClose,
}) => {
  const [selectedUnits, setSelectedUnits] = useState<string[]>([
    'aegis_ram',
    'tidehook',
    'siren_mortar',
  ]);
  const [mode, setMode] = useState<GameMode>('CAMPAIGN');
  const [difficulty, setDifficulty] = useState<Difficulty>('NORMAL');
  const [startThemeId, setStartThemeId] = useState<ThemeId>('salt_signal');

  const presetIds: Exclude<SquadId, 'custom'>[] = [
    'salt_salvage',
    'kiln_wardens',
    'rail_breakers',
  ];
  const difficulties: Difficulty[] = ['NORMAL', 'HARD', 'IRONMAN'];

  const matchingPreset = presetIds.find((pid) => {
    const req = SQUAD_DEFS[pid].unitDefIds;
    return (
      selectedUnits.length === 3 &&
      req.every((u) => selectedUnits.includes(u))
    );
  });

  const handleToggleUnit = (unitId: string) => {
    if (!career.unlockedUnitIds.includes(unitId)) return;
    if (selectedUnits.includes(unitId)) {
      setSelectedUnits((prev) => prev.filter((id) => id !== unitId));
    } else if (selectedUnits.length < 3) {
      setSelectedUnits((prev) => [...prev, unitId]);
    } else {
      setSelectedUnits((prev) => [prev[0], prev[1], unitId]);
    }
  };

  const handleApplyPreset = (pid: Exclude<SquadId, 'custom'>) => {
    const def = SQUAD_DEFS[pid];
    const allUnlocked = def.unitDefIds.every((id) =>
      career.unlockedUnitIds.includes(id)
    );
    if (!allUnlocked) return;
    setSelectedUnits([...def.unitDefIds]);
    setStartThemeId(def.themeId);
  };

  const canLaunch =
    selectedUnits.length === 3 &&
    selectedUnits.every((id) => career.unlockedUnitIds.includes(id));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'SETUP_TITLE')}
    >
      <div className="w-full max-w-4xl bg-[#0a1828] border border-[#2a4a6b] p-4 shadow-2xl max-h-[92vh] flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-[#1d3752] pb-2 shrink-0">
          <div>
            <h2 className="font-display text-2xl font-bold text-white tracking-wide leading-none">
              {t(locale, 'SETUP_TITLE')}
            </h2>
            <p className="text-xs text-[#9cb4c9] mt-1">{t(locale, 'SETUP_ROSTER_HINT')}</p>
          </div>
          <div className="flex items-center gap-3">
            <div
              data-career-shards={career.salvageShards}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0f2236] border border-[#f59e0b]/60 text-xs"
            >
              <Coins className="w-4 h-4 text-[#fbbf24]" />
              <span className="text-[#cbd5e1]">{t(locale, 'SHARDS_LABEL')}:</span>
              <span className="font-mono-tab font-bold text-[#fde047] text-sm">
                {career.salvageShards}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t(locale, 'BTN_CLOSE')}
              className="p-1.5 text-[#9cb4c9] hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto space-y-3 pr-1 min-h-0 flex-1">

        {/* Operation Mode Selector: Campaign vs Endless */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[#9cb4c9] uppercase tracking-wider">
            {t(locale, 'MODE_LABEL')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              data-mode-option="CAMPAIGN"
              onClick={() => setMode('CAMPAIGN')}
              className={`p-2.5 text-left border transition-colors cursor-pointer ${
                mode === 'CAMPAIGN'
                  ? 'bg-[#132c47] border-[#f97316] shadow-[0_0_0_1px_#f97316]'
                  : 'bg-[#0d1f32] border-[#1f3954] hover:border-[#39628a]'
              }`}
            >
              <div className="font-display text-base font-bold text-white">
                {t(locale, 'MODE_CAMPAIGN')}
              </div>
              <p className="text-[11px] text-[#9cb4c9] mt-0.5">{t(locale, 'MODE_CAMPAIGN_DESC')}</p>
            </button>
            <button
              type="button"
              data-mode-option="ENDLESS"
              onClick={() => setMode('ENDLESS')}
              className={`p-2.5 text-left border transition-colors cursor-pointer ${
                mode === 'ENDLESS'
                  ? 'bg-[#122a3c] border-[#22d3ee] shadow-[0_0_0_1px_#22d3ee]'
                  : 'bg-[#0d1f32] border-[#1f3954] hover:border-[#39628a]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-[#67e8f9] flex items-center gap-1.5">
                  <InfinityIcon className="w-4 h-4" />
                  <span>{t(locale, 'MODE_ENDLESS')}</span>
                </span>
                {(career.bestEndlessWave ?? 0) > 0 && (
                  <span className="font-mono-tab text-[10px] text-[#fde047]">
                    {t(locale, 'ENDLESS_BEST_WAVE')}: {career.bestEndlessWave}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#a7bfd4] mt-0.5">{t(locale, 'MODE_ENDLESS_DESC')}</p>
            </button>
          </div>
        </div>

        {/* Active 3-Unit Squad Bar + Quick Presets */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 bg-[#07121e] border border-[#1d3650] p-3">
          <div className="lg:col-span-7 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#fb923c] uppercase tracking-wider">
                {t(locale, 'SETUP_ACTIVE_SLOTS')} ({selectedUnits.length}/3)
              </span>
              <span className="text-[11px] text-[#9cb4c9]">
                {matchingPreset
                  ? t(locale, SQUAD_DEFS[matchingPreset].nameKey)
                  : t(locale, 'SQUAD_CUSTOM_NAME')}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((slotIdx) => {
                const uid = selectedUnits[slotIdx];
                const def = uid ? PLAYER_UNIT_DEFS[uid] : null;
                return (
                  <div
                    key={slotIdx}
                    className={`p-2 border flex items-center gap-2 min-h-[54px] ${
                      def
                        ? 'bg-[#122942] border-[#f97316]'
                        : 'bg-[#091522] border-dashed border-[#294461]'
                    }`}
                  >
                    {def ? (
                      <>
                        {def.portraitPath && (
                          <img
                            src={def.portraitPath}
                            alt={t(locale, def.nameKey)}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 object-cover border border-[#f97316]/60 shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">
                            {t(locale, def.nameKey)}
                          </div>
                          <div className="text-[10px] font-mono-tab text-[#9cb4c9]">
                            HP {def.maxHp} · MV {def.moveRange}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] text-[#64748b] w-full text-center">
                        Slot #{slotIdx + 1}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-1.5 border-t lg:border-t-0 lg:border-l border-[#1c344d] pt-2 lg:pt-0 lg:pl-3">
            <div className="text-xs font-semibold text-[#9cb4c9] uppercase tracking-wider">
              {t(locale, 'SETUP_PRESETS')}
            </div>
            <div className="grid grid-cols-3 lg:grid-cols-1 gap-1.5">
              {presetIds.map((pid) => {
                const def = SQUAD_DEFS[pid];
                const unlockedCount = def.unitDefIds.filter((id) =>
                  career.unlockedUnitIds.includes(id)
                ).length;
                const ready = unlockedCount === 3;
                const active = matchingPreset === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    data-squad-option={pid}
                    disabled={!ready}
                    onClick={() => handleApplyPreset(pid)}
                    className={`flex items-center justify-between px-2.5 py-1.5 text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[#f97316] text-[#07111e] border-[#fdba74] cursor-pointer'
                        : ready
                        ? 'bg-[#0e2236] hover:bg-[#173552] text-[#e2eef8] border-[#264668] cursor-pointer'
                        : 'bg-[#091420] text-[#5d748c] border-[#1a2e42] cursor-not-allowed'
                    }`}
                  >
                    <span className="truncate">{t(locale, def.nameKey)}</span>
                    <span className="font-mono-tab text-[10px] shrink-0 ml-1">
                      {ready ? '3/3' : `${unlockedCount}/3`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 9-Unit Character Roster & Unlock Grid */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#9cb4c9] uppercase tracking-wider">
              {t(locale, 'SETUP_ROSTER_TITLE')} ({career.unlockedUnitIds.length}/9)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {ALL_PLAYER_UNIT_IDS.map((uid) => {
              const def = PLAYER_UNIT_DEFS[uid];
              const unlocked = career.unlockedUnitIds.includes(uid);
              const slotIndex = selectedUnits.indexOf(uid);
              const inSquad = slotIndex >= 0;
              const unlockCost = def.unlockCost ?? 0;
              const canAffordUnlock = career.salvageShards >= unlockCost;
              const themeColor =
                def.themeId === 'salt_signal'
                  ? 'text-[#38bdf8]'
                  : def.themeId === 'kiln_flood'
                  ? 'text-[#fb923c]'
                  : 'text-[#facc15]';

              return (
                <div
                  key={uid}
                  data-roster-unit={uid}
                  className={`p-2 border transition-colors flex flex-col justify-between gap-1.5 ${
                    inSquad
                      ? 'bg-[#132c47] border-[#f97316] shadow-[0_0_0_1px_#f97316]'
                      : unlocked
                      ? 'bg-[#0d1f32] border-[#1f3954] hover:border-[#3c658f]'
                      : 'bg-[#081320] border-[#192b3f]'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handleToggleUnit(uid)}
                    className={`flex items-start gap-2 text-left w-full ${
                      unlocked ? 'cursor-pointer' : 'cursor-default opacity-75'
                    }`}
                  >
                    <div className="relative w-10 h-10 shrink-0 border border-[#2c4b6b] overflow-hidden">
                      {def.portraitPath && (
                        <img
                          src={def.portraitPath}
                          alt={t(locale, def.nameKey)}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-cover ${!unlocked ? 'grayscale opacity-50' : ''}`}
                        />
                      )}
                      {inSquad && (
                        <span className="absolute top-0 left-0 bg-[#f97316] text-[#07111e] font-mono-tab text-[10px] font-bold px-1">
                          #{slotIndex + 1}
                        </span>
                      )}
                      {!unlocked && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                          <Lock className="w-4 h-4 text-[#fbbf24]" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display text-sm font-bold text-white truncate">
                          {t(locale, def.nameKey)}
                        </span>
                        <span className={`text-[10px] font-mono-tab shrink-0 ${themeColor}`}>
                          {def.themeId === 'salt_signal'
                            ? 'S1'
                            : def.themeId === 'kiln_flood'
                            ? 'S2'
                            : 'S3'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9cb4c9] leading-tight line-clamp-2 mt-0.5">
                        {t(locale, def.roleKey)}
                      </div>
                      <div className="text-[10px] font-mono-tab text-[#cbd5e1] mt-1">
                        HP {def.maxHp} · MV {def.moveRange}
                        {def.armor ? ' · ARM' : ''}
                        {def.flying ? ' · FLY' : ''}
                      </div>
                    </div>
                  </button>

                  {!unlocked ? (
                    <button
                      type="button"
                      data-unlock-unit={uid}
                      disabled={!canAffordUnlock}
                      onClick={() => onUnlockUnit(uid)}
                      className={`w-full flex items-center justify-center gap-1.5 py-1.5 text-xs font-bold border transition-colors ${
                        canAffordUnlock
                          ? 'bg-[#f59e0b] hover:bg-[#fbbf24] text-[#07111e] border-[#fde68a] cursor-pointer'
                          : 'bg-[#0b1725] text-[#5c7288] border-[#1b2e43] cursor-not-allowed'
                      }`}
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>
                        {t(locale, 'BTN_UNLOCK_UNIT')} ({def.unlockCost} Shards)
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between text-[10px] font-semibold pt-1 border-t border-[#1b334c]">
                      <span className="text-[#8fa9c2] truncate">
                        {t(locale, WEAPONS[def.weaponIds[0]]?.nameKey ?? '')}
                      </span>
                      <span className={inSquad ? 'text-[#fb923c]' : 'text-[#5eead4]'}>
                        {inSquad ? t(locale, 'SETUP_UNIT_IN_SQUAD') : '+'}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Difficulty & Starting Sector side-by-side */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#9cb4c9] uppercase tracking-wider">
              {t(locale, 'DIFF_LABEL')}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {difficulties.map((d) => {
                const selected = difficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    data-diff-option={d}
                    onClick={() => setDifficulty(d)}
                    className={`text-left p-2 border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#132c47] border-[#2dd4bf]'
                        : 'bg-[#0d1f32] border-[#1f3954] hover:border-[#39628a]'
                    }`}
                  >
                    <div className="font-display text-sm font-bold text-white">
                      {t(locale, `DIFF_${d}`)}
                    </div>
                    <p className="text-[10px] text-[#9cb4c9] mt-0.5 leading-snug line-clamp-2">
                      {t(locale, `DIFF_${d}_DESC`)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#9cb4c9] uppercase tracking-wider">
              {t(locale, 'SETUP_START_SECTOR')}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {SECTOR_THEME_ORDER.map((tid) => {
                const b = BIOMES[tid];
                const selected = startThemeId === tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    data-sector-option={tid}
                    onClick={() => setStartThemeId(tid)}
                    className={`p-2 text-left border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#132c47] border-[#fbbf24]'
                        : 'bg-[#0d1f32] border-[#1f3954] hover:border-[#39628a]'
                    }`}
                  >
                    <div className="text-xs font-bold text-white leading-tight">
                      {t(locale, b.nameKey)}
                    </div>
                    <div className="text-[10px] text-[#9cb4c9] mt-0.5 line-clamp-2">
                      {t(locale, b.subtitleKey)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#1d3752] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-[#0e2135] hover:bg-[#17324e] text-[#cbd5e1] text-sm font-semibold border border-[#244160] cursor-pointer"
          >
            {t(locale, 'BTN_CANCEL')}
          </button>
          <button
            type="button"
            disabled={!canLaunch}
            data-launch-campaign="true"
            onClick={() =>
              onLaunch({
                squadId: matchingPreset ?? 'custom',
                customUnitIds: selectedUnits,
                difficulty,
                startThemeId,
                mode,
              })
            }
            className={`flex items-center gap-2 px-6 py-2.5 font-bold text-sm tracking-wide ${
              canLaunch
                ? mode === 'ENDLESS'
                  ? 'bg-[#22d3ee] hover:bg-[#67e8f9] text-[#07111e] cursor-pointer'
                  : 'bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] cursor-pointer'
                : 'bg-[#182c42] text-[#64748b] cursor-not-allowed'
            }`}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>
              {mode === 'ENDLESS'
                ? `${t(locale, 'BTN_LAUNCH_OP')} (${t(locale, 'MODE_ENDLESS')})`
                : t(locale, 'BTN_LAUNCH_OP')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface RemnantDraftModalProps {
  locale: Locale;
  choices: AncientRemnantId[];
  wave: number;
  ownedCount: number;
  onPick: (choice: AncientRemnantId | 'SKIP_FOR_CORES') => void;
}

export const RemnantDraftModal: React.FC<RemnantDraftModalProps> = ({
  locale,
  choices,
  wave,
  ownedCount,
  onPick,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'ENDLESS_DRAFT_TITLE')}
    >
      <div className="w-full max-w-3xl bg-[#0a1828] border border-[#22d3ee] p-6 space-y-5 shadow-2xl">
        <div className="text-center space-y-1">
          <Gem className="w-9 h-9 text-[#22d3ee] mx-auto" />
          <h2 className="font-display text-3xl font-bold text-white tracking-wide">
            {t(locale, 'ENDLESS_DRAFT_TITLE')}
          </h2>
          <p className="text-xs text-[#9cb4c9]">
            {t(locale, 'ENDLESS_DRAFT_SUB')} · {t(locale, 'ENDLESS_WAVE')} {wave} · Active: {ownedCount}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {choices.map((rid) => {
            const def = ANCIENT_REMNANTS[rid];
            if (!def) return null;
            const meta = RARITY_META[def.rarity];
            return (
              <button
                key={rid}
                type="button"
                data-draft-remnant={rid}
                onClick={() => onPick(rid)}
                className={`p-4 border text-left space-y-2 transition-transform hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between ${meta.bgClass} ${meta.borderClass}`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono-tab text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: meta.hex }}
                    >
                      {getRarityLabel(def.rarity, locale)}
                    </span>
                    <Gem className="w-4 h-4 shrink-0" style={{ color: meta.hex }} />
                  </div>
                  <div className={`font-display text-lg font-bold leading-tight ${meta.textClass}`}>
                    {getRemnantName(rid, locale)}
                  </div>
                  <p className="text-xs text-[#e2eef8] leading-snug">
                    {getRemnantDesc(rid, locale)}
                  </p>
                </div>
                <div className="pt-2 border-t border-white/10 text-[11px] font-mono-tab text-[#fde047]">
                  {getRemnantShort(rid, locale)}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex justify-center pt-1">
          <button
            type="button"
            data-draft-skip="true"
            onClick={() => onPick('SKIP_FOR_CORES')}
            className="px-4 py-2 text-xs font-semibold bg-[#10263e] hover:bg-[#193859] text-[#5eead4] border border-[#2dd4bf]/50 cursor-pointer"
          >
            {t(locale, 'ENDLESS_DRAFT_SKIP')}
          </button>
        </div>
      </div>
    </div>
  );
};

interface RelicModalProps {
  locale: Locale;
  ownedRelics: SectorRelicId[];
  onPickRelic: (relicId: SectorRelicId) => void;
}

export const RelicModal: React.FC<RelicModalProps> = ({ locale, ownedRelics, onPickRelic }) => {
  const allRelics: SectorRelicId[] = ['SEAWALL_CAPACITOR', 'KILN_FORGING', 'OVERDRIVE_PISTONS'];
  const available = allRelics.filter((r) => !ownedRelics.includes(r));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'RELIC_MODAL_TITLE')}
    >
      <div className="w-full max-w-xl bg-[#0a1828] border border-[#fbbf24] p-6 space-y-5 shadow-2xl">
        <div className="text-center space-y-1">
          <Sparkles className="w-9 h-9 text-[#fbbf24] mx-auto" />
          <h2 className="font-display text-3xl font-bold text-white tracking-wide">
            {t(locale, 'RELIC_MODAL_TITLE')}
          </h2>
          <p className="text-xs text-[#9cb4c9]">{t(locale, 'RELIC_MODAL_SUB')}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(available.length > 0 ? available : allRelics).map((rid) => {
            const def = SECTOR_RELICS[rid];
            return (
              <button
                key={rid}
                type="button"
                onClick={() => onPickRelic(rid)}
                className="p-4 bg-[#0e2236] hover:bg-[#173552] border border-[#2a4d70] hover:border-[#fbbf24] text-left space-y-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-5 h-5 text-[#fbbf24]" />
                <div className="font-display text-lg font-bold text-white">
                  {t(locale, def.nameKey)}
                </div>
                <p className="text-xs text-[#9cb4c9] leading-snug">{t(locale, def.descKey)}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface AchievementsModalProps {
  locale: Locale;
  career: CareerProfile;
  onClose: () => void;
}

export const AchievementsModal: React.FC<AchievementsModalProps> = ({
  locale,
  career,
  onClose,
}) => {
  const [codexFilter, setCodexFilter] = useState<'ALL' | RemnantRarity>('ALL');
  const unlockedSet = new Set(career.unlockedAchievements);
  const discoveredSet = new Set(career.discoveredRemnants);

  const codexRemnants = useMemo(() => {
    const ids =
      codexFilter === 'ALL'
        ? ALL_ANCIENT_REMNANT_IDS
        : ALL_ANCIENT_REMNANT_IDS.filter((rid) => ANCIENT_REMNANTS[rid]?.rarity === codexFilter);
    return ids;
  }, [codexFilter]);

  const discoveredByRarity = useMemo(() => {
    const counts: Record<RemnantRarity, { found: number; total: number }> = {
      COMMON: { found: 0, total: 0 },
      RARE: { found: 0, total: 0 },
      EPIC: { found: 0, total: 0 },
      LEGEND: { found: 0, total: 0 },
      COSMIC_GOD: { found: 0, total: 0 },
    };
    for (const rid of ALL_ANCIENT_REMNANT_IDS) {
      const r = ANCIENT_REMNANTS[rid].rarity;
      counts[r].total++;
      if (discoveredSet.has(rid)) counts[r].found++;
    }
    return counts;
  }, [discoveredSet]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'ACH_MODAL_TITLE')}
    >
      <div className="w-full max-w-3xl bg-[#0a1828] border border-[#284869] p-6 space-y-4 shadow-2xl max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-[#1d3752] pb-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <Award className="w-6 h-6 text-[#fbbf24]" />
            <h2 className="font-display text-2xl font-bold text-white tracking-wide">
              {t(locale, 'ACH_MODAL_TITLE')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'BTN_CLOSE')}
            className="p-1.5 text-[#9cb4c9] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Career Summary Strip */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center bg-[#07121e] border border-[#1d344e] p-3 shrink-0">
          <div>
            <div className="text-[10px] text-[#8fa9c2]">{t(locale, 'SHARDS_LABEL')}</div>
            <div className="font-mono-tab text-base font-bold text-[#fde047]">
              {career.salvageShards}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#8fa9c2]">{t(locale, 'CODEX_ROSTER')}</div>
            <div className="font-mono-tab text-base font-bold text-[#fb923c]">
              {career.unlockedUnitIds.length}/9
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#8fa9c2]">{t(locale, 'HUD_REMNANTS')}</div>
            <div className="font-mono-tab text-base font-bold text-[#facc15]">
              {career.discoveredRemnants.length}/{ALL_ANCIENT_REMNANT_IDS.length}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#8fa9c2]">{t(locale, 'ENDLESS_BEST_WAVE')}</div>
            <div className="font-mono-tab text-base font-bold text-[#22d3ee]">
              {career.bestEndlessWave ?? 0}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#8fa9c2]">{t(locale, 'STAT_KILLS')}</div>
            <div className="font-mono-tab text-base font-bold text-[#2dd4bf]">{career.totalKills}</div>
          </div>
          <div>
            <div className="text-[10px] text-[#8fa9c2]">{t(locale, 'BTN_CAREER')}</div>
            <div className="font-mono-tab text-base font-bold text-[#fbbf24]">
              {career.unlockedAchievements.length}/{ACHIEVEMENTS.length}
            </div>
          </div>
        </div>

        {/* Scrollable Content: 108-Remnant Codex + Medals */}
        <div className="overflow-y-auto space-y-4 pr-1">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#facc15] uppercase tracking-wider">
                <Gem className="w-3.5 h-3.5" />
                <span>
                  {t(locale, 'CODEX_REMNANTS')} ({career.discoveredRemnants.length}/{ALL_ANCIENT_REMNANT_IDS.length})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCodexFilter('ALL')}
                  className={`px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                    codexFilter === 'ALL'
                      ? 'bg-[#f97316] text-[#07111e] border-[#fdba74]'
                      : 'bg-[#08131f] text-[#9cb4c9] border-[#1f3954]'
                  }`}
                >
                  {t(locale, 'REMNANT_FILTER_ALL')}
                </button>
                {RARITY_ORDER.map((r) => {
                  const meta = RARITY_META[r];
                  const stat = discoveredByRarity[r];
                  const active = codexFilter === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      data-codex-filter={r}
                      onClick={() => setCodexFilter(r)}
                      className={`px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                        active
                          ? `${meta.bgClass} ${meta.textClass} ${meta.borderClass}`
                          : 'bg-[#08131f] text-[#9cb4c9] border-[#1f3954] hover:text-white'
                      }`}
                    >
                      {getRarityLabel(r, locale)} {stat.found}/{stat.total}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-60 overflow-y-auto pr-1">
              {codexRemnants.map((rid) => {
                const def = ANCIENT_REMNANTS[rid];
                const meta = RARITY_META[def.rarity];
                const found = discoveredSet.has(rid);
                return (
                  <div
                    key={rid}
                    title={found ? getRemnantDesc(rid, locale) : getRarityLabel(def.rarity, locale)}
                    className={`p-2 border text-xs ${
                      found
                        ? `${meta.bgClass} ${meta.borderClass}`
                        : 'bg-[#08131f] border-[#1a2f46] opacity-55'
                    }`}
                  >
                    <div
                      className="font-mono-tab text-[9px] font-bold uppercase"
                      style={{ color: meta.hex }}
                    >
                      {getRarityLabel(def.rarity, locale)}
                    </div>
                    <div className={`font-bold truncate ${found ? meta.textClass : 'text-[#64748b]'}`}>
                      {found ? getRemnantName(rid, locale) : '???'}
                    </div>
                    <div className="text-[10px] text-[#cbd5e1] truncate mt-0.5">
                      {found ? getRemnantShort(rid, locale) : 'Undiscovered'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ACHIEVEMENTS.map((ach) => {
              const done = unlockedSet.has(ach.id);
              return (
                <div
                  key={ach.id}
                  className={`p-3 border flex items-start gap-2.5 ${
                    done
                      ? 'bg-[#0f2634] border-[#2dd4bf]/70'
                      : 'bg-[#08131f] border-[#1a2f46] opacity-65'
                  }`}
                >
                  <div
                    className={`w-6 h-6 shrink-0 flex items-center justify-center border mt-0.5 ${
                      done
                        ? 'bg-[#2dd4bf] text-[#07111e] border-[#99f6e4]'
                        : 'bg-[#0c1a2a] text-[#4b6278] border-[#223952]'
                    }`}
                  >
                    {done ? <Check className="w-4 h-4" /> : <Award className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">{t(locale, ach.nameKey)}</div>
                    <div className="text-[11px] text-[#9cb4c9] leading-snug mt-0.5">
                      {t(locale, ach.descKey)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] font-bold text-sm cursor-pointer shrink-0"
        >
          {t(locale, 'BTN_CLOSE')}
        </button>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  locale: Locale;
  uiSettings: UiSettings;
  audioSettings: AudioSettings;
  onChangeLocale: (loc: Locale) => void;
  onUpdateUi: (patch: Partial<UiSettings>) => void;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  locale,
  uiSettings,
  audioSettings,
  onChangeLocale,
  onUpdateUi,
  onUpdateAudio,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'BTN_SETTINGS')}
    >
      <div className="w-full max-w-md bg-[#0a1828] border border-[#284869] p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1d3752] pb-3">
          <h2 className="font-display text-2xl font-bold text-white">{t(locale, 'BTN_SETTINGS')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'BTN_CLOSE')}
            className="p-1.5 text-[#9cb4c9] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[#9cb4c9]">{t(locale, 'SET_LANGUAGE')}</div>
          <div className="grid grid-cols-2 gap-2">
            {(['en', 'th'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => onChangeLocale(loc)}
                className={`py-2 text-xs font-bold border cursor-pointer ${
                  locale === loc
                    ? 'bg-[#f97316] text-[#07111e] border-[#fdba74]'
                    : 'bg-[#0f2338] text-[#cbd5e1] border-[#244261]'
                }`}
              >
                {loc === 'en' ? 'English' : 'ภาษาไทย'}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[#9cb4c9]">{t(locale, 'SET_ANIM_SPEED')}</div>
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { label: '1×', val: 1 },
              { label: '1.5×', val: 1.5 },
              { label: '2×', val: 2 },
              { label: 'Instant', val: 10 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => onUpdateUi({ animSpeed: opt.val })}
                className={`py-1.5 text-xs font-mono-tab font-semibold border cursor-pointer ${
                  uiSettings.animSpeed === opt.val
                    ? 'bg-[#2dd4bf] text-[#07111e] border-[#99f6e4]'
                    : 'bg-[#0f2338] text-[#cbd5e1] border-[#244261]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[#9cb4c9]">{t(locale, 'SET_TEXT_SCALE')}</div>
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 1.15, 1.3].map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => onUpdateUi({ textScale: sc })}
                className={`py-1.5 text-xs font-mono-tab font-semibold border cursor-pointer ${
                  uiSettings.textScale === sc
                    ? 'bg-[#2dd4bf] text-[#07111e] border-[#99f6e4]'
                    : 'bg-[#0f2338] text-[#cbd5e1] border-[#244261]'
                }`}
              >
                {Math.round(sc * 100)}%
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between py-2 border-y border-[#1b334c] cursor-pointer">
          <span className="text-xs font-semibold text-[#e2eef8]">{t(locale, 'SET_COLORBLIND')}</span>
          <input
            type="checkbox"
            checked={uiSettings.highContrast}
            onChange={(e) => onUpdateUi({ highContrast: e.target.checked })}
            className="w-4 h-4 accent-[#f97316]"
          />
        </label>

        <div className="space-y-3">
          {(
            [
              ['master', 'SET_MASTER_VOL'],
              ['bgm', 'SET_BGM_VOL'],
              ['sfx', 'SET_SFX_VOL'],
            ] as const
          ).map(([field, labelKey]) => (
            <div key={field} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#9cb4c9]">{t(locale, labelKey)}</span>
                <span className="font-mono-tab text-[#e2eef8]">
                  {Math.round(audioSettings[field] * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(audioSettings[field] * 100)}
                onChange={(e) => onUpdateAudio({ [field]: Number(e.target.value) / 100 })}
                className="w-full accent-[#f97316]"
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] font-bold text-sm cursor-pointer"
        >
          {t(locale, 'BTN_CLOSE')}
        </button>
      </div>
    </div>
  );
};

interface PauseModalProps {
  locale: Locale;
  onResume: () => void;
  onRestartBattle: () => void;
  onReturnMap: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  locale,
  onResume,
  onRestartBattle,
  onReturnMap,
  onReturnTitle,
}) => (
  <div
    className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
    role="dialog"
    aria-modal="true"
    aria-label={t(locale, 'PAUSE_TITLE')}
  >
    <div className="w-full max-w-sm bg-[#0a1828] border border-[#284869] p-6 space-y-4 shadow-2xl">
      <h2 className="font-display text-3xl font-bold text-white text-center tracking-wide">
        {t(locale, 'PAUSE_TITLE')}
      </h2>
      <div className="flex flex-col gap-2.5 pt-2">
        <button
          type="button"
          onClick={onResume}
          className="flex items-center justify-center gap-2 py-3 bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] font-bold text-sm cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>{t(locale, 'BTN_RESUME')}</span>
        </button>
        <button
          type="button"
          onClick={onRestartBattle}
          className="flex items-center justify-center gap-2 py-2.5 bg-[#10263e] hover:bg-[#193859] text-[#eef4f8] font-semibold text-sm border border-[#27496c] cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>{t(locale, 'BTN_RESTART')}</span>
        </button>
        <button
          type="button"
          onClick={onReturnMap}
          className="py-2.5 bg-[#10263e] hover:bg-[#193859] text-[#cbd5e1] font-semibold text-sm border border-[#244160] cursor-pointer"
        >
          {t(locale, 'BTN_TO_MAP')}
        </button>
        <button
          type="button"
          onClick={onReturnTitle}
          className="py-2.5 bg-[#081320] hover:bg-[#12253a] text-[#9cb4c9] font-semibold text-sm border border-[#1d344c] cursor-pointer"
        >
          {t(locale, 'BTN_TO_TITLE')}
        </button>
      </div>
    </div>
  </div>
);

interface RewardModalProps {
  locale: Locale;
  mission: MissionNode;
  run: RunState;
  earnedShards?: number;
  collectedRemnants?: AncientRemnantId[];
  onClaim: (choice: 'CORES' | 'INTEGRITY' | 'WEAPON') => void;
}

export const RewardModal: React.FC<RewardModalProps> = ({
  locale,
  mission,
  run,
  earnedShards = 0,
  collectedRemnants = [],
  onClaim,
}) => {
  const wpn = WEAPONS[mission.rewardWeaponId];
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'REWARD_TITLE')}
    >
      <div className="w-full max-w-xl bg-[#0a1828] border border-[#2dd4bf] p-6 space-y-5 shadow-2xl">
        <div className="text-center space-y-1.5">
          <Award className="w-9 h-9 text-[#2dd4bf] mx-auto" />
          <h2 className="font-display text-3xl font-bold text-white tracking-wide">
            {t(locale, 'REWARD_TITLE')}
          </h2>
          <p className="text-xs text-[#9cb4c9]">{t(locale, 'REWARD_SUB')}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {earnedShards > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#1e1a0c] border border-[#f59e0b]/70 text-xs font-bold text-[#fde047]">
                <Coins className="w-3.5 h-3.5" />+{earnedShards} {t(locale, 'SHARDS_LABEL')}
              </span>
            )}
            {run.pendingBonusEarned && (
              <span className="inline-block px-2.5 py-1 bg-[#123322] border border-[#4ade80] text-xs font-bold text-[#86efac]">
                {t(locale, 'REWARD_BONUS_EARNED')}
              </span>
            )}
            {collectedRemnants.map((rid, idx) => {
              const def = ANCIENT_REMNANTS[rid];
              if (!def) return null;
              const meta = RARITY_META[def.rarity];
              return (
                <span
                  key={`${rid}-${idx}`}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 border text-xs font-bold ${meta.bgClass} ${meta.borderClass} ${meta.textClass}`}
                >
                  <Gem className="w-3.5 h-3.5" style={{ color: meta.hex }} />
                  {getRemnantName(rid, locale)} ({getRemnantShort(rid, locale)})
                </span>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => onClaim('CORES')}
            className="p-4 bg-[#0e2236] hover:bg-[#153350] border border-[#2a4d70] hover:border-[#2dd4bf] text-left space-y-2 transition-colors cursor-pointer"
          >
            <Cpu className="w-5 h-5 text-[#2dd4bf]" />
            <div className="font-display text-lg font-bold text-white">
              +{mission.rewardCores} {t(locale, 'HUD_CORES')}
            </div>
            <div className="text-xs text-[#9cb4c9]">
              {locale === 'en'
                ? 'Spend in Armory & Trade Market for Upgrades, Weapons, or Remnants.'
                : 'ใช้อัปเกรด ซื้ออาวุธ หรือซื้อวัตถุโบราณในตลาดซื้อขาย'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onClaim('INTEGRITY')}
            className="p-4 bg-[#0e2236] hover:bg-[#153350] border border-[#2a4d70] hover:border-[#f97316] text-left space-y-2 transition-colors cursor-pointer"
          >
            <Shield className="w-5 h-5 text-[#f97316]" />
            <div className="font-display text-lg font-bold text-white">
              +{mission.rewardIntegrity + 1} {t(locale, 'HUD_INTEGRITY')}
            </div>
            <div className="text-xs text-[#9cb4c9]">
              {locale === 'en'
                ? `Restore grid (${run.integrity}/${run.maxIntegrity}).`
                : `ฟื้นฟูพลังงานหอสัญญาณ (${run.integrity}/${run.maxIntegrity})`}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onClaim('WEAPON')}
            className="p-4 bg-[#0e2236] hover:bg-[#153350] border border-[#2a4d70] hover:border-[#fbbf24] text-left space-y-2 transition-colors cursor-pointer"
          >
            <Award className="w-5 h-5 text-[#fbbf24]" />
            <div className="font-display text-lg font-bold text-white">
              {wpn ? t(locale, wpn.nameKey) : 'Salvage'}
            </div>
            <div className="text-xs text-[#9cb4c9]">{wpn ? t(locale, wpn.descKey) : ''}</div>
            <div className="text-[10px] font-bold text-[#fde047]">{t(locale, 'REWARD_STORE_WEAPON')}</div>
          </button>
        </div>
      </div>
    </div>
  );
};

interface EndRunModalProps {
  locale: Locale;
  outcome: 'VICTORY' | 'DEFEAT';
  run: RunState;
  onPlayAgain: () => void;
  onToTitle: () => void;
}

export const EndRunModal: React.FC<EndRunModalProps> = ({
  locale,
  outcome,
  run,
  onPlayAgain,
  onToTitle,
}) => {
  const isWin = outcome === 'VICTORY';
  const isEndless = run.mode === 'ENDLESS';
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full max-w-md bg-[#0a1828] border p-6 space-y-5 shadow-2xl ${
          isWin ? 'border-[#2dd4bf]' : 'border-[#ef4444]'
        }`}
      >
        <div className="text-center space-y-2">
          {isWin ? (
            <Award className="w-10 h-10 text-[#2dd4bf] mx-auto" />
          ) : (
            <Skull className="w-10 h-10 text-[#f87171] mx-auto" />
          )}
          <h2 className="font-display text-3xl font-bold text-white tracking-wide">
            {t(locale, isWin ? 'VICTORY_TITLE' : 'DEFEAT_TITLE')}
          </h2>
          <p className="text-xs text-[#a5bdd3]">
            {t(locale, isWin ? 'VICTORY_SUB' : 'DEFEAT_SUB')} ·{' '}
            {isEndless ? t(locale, 'MODE_ENDLESS') : t(locale, 'MODE_CAMPAIGN')} ·{' '}
            {t(locale, `DIFF_${run.difficulty}`)}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center bg-[#07121e] border border-[#1d344e] p-3">
          {isEndless ? (
            <>
              <div>
                <div className="text-[11px] text-[#8fa9c2]">{t(locale, 'ENDLESS_WAVE')}</div>
                <div className="font-mono-tab text-lg font-bold text-[#22d3ee]">
                  {run.endlessWave}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8fa9c2]">{t(locale, 'HUD_REMNANTS')}</div>
                <div className="font-mono-tab text-lg font-bold text-[#facc15]">
                  {run.ancientRemnants.length}
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="text-[11px] text-[#8fa9c2]">{t(locale, 'STAT_SECTORS')}</div>
                <div className="font-mono-tab text-lg font-bold text-[#fbbf24]">
                  {run.sectorsCleared}/3
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8fa9c2]">{t(locale, 'STAT_MISSIONS')}</div>
                <div className="font-mono-tab text-lg font-bold text-white">
                  {run.missionsCompleted}/15
                </div>
              </div>
            </>
          )}
          <div>
            <div className="text-[11px] text-[#8fa9c2]">{t(locale, 'STAT_KILLS')}</div>
            <div className="font-mono-tab text-lg font-bold text-[#2dd4bf]">
              {run.totalEnemiesKilled}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#8fa9c2]">{t(locale, 'STAT_ENV_KILLS')}</div>
            <div className="font-mono-tab text-lg font-bold text-[#38bdf8]">
              {run.totalEnvKills}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 py-3 bg-[#f97316] hover:bg-[#fb923c] text-[#07111e] font-bold text-sm cursor-pointer"
          >
            {t(locale, 'BTN_PLAY_AGAIN')}
          </button>
          <button
            type="button"
            onClick={onToTitle}
            className="px-4 py-3 bg-[#10263e] hover:bg-[#193859] text-[#cbd5e1] font-semibold text-sm border border-[#264668] cursor-pointer"
          >
            {t(locale, 'BTN_TO_TITLE')}
          </button>
        </div>
      </div>
    </div>
  );
};
