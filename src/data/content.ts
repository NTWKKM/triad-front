import { SectorRelicId, SquadId, ThemeId, WeaponDef } from '../core/types';

export * from './remnants';
export * from './mutators';

export interface BiomeDef {
  id: ThemeId;
  sectorIndex: number;
  nameKey: string;
  subtitleKey: string;
  bossDefId: string;
  bossPortrait: string;
  oceanDeep: string;
  oceanShallow: string;
  groundLight: string;
  groundDark: string;
  groundSide: string;
  mountainTop: string;
  mountainSide: string;
  chasmColor: string;
  playerAccent: string;
  enemyAccent: string;
  structureAccent: string;
  wavePool: string[];
}

export interface SquadDef {
  id: Exclude<SquadId, 'custom'>;
  themeId: ThemeId;
  nameKey: string;
  descKey: string;
  unitDefIds: string[];
  leadPortrait: string;
}

export interface UnitDef {
  id: string;
  nameKey: string;
  roleKey: string;
  themeId?: ThemeId;
  unlockCost?: number;
  maxHp: number;
  moveRange: number;
  armor: boolean;
  flying: boolean;
  massive: boolean;
  explodeOnDeath: boolean;
  explodeOnAnyDeath: boolean;
  priority: number;
  weaponIds: string[];
  portraitPath?: string;
}

export interface SectorRelicDef {
  id: SectorRelicId;
  nameKey: string;
  descKey: string;
}

export interface AchievementDef {
  id: string;
  nameKey: string;
  descKey: string;
}

export const BIOMES: Record<ThemeId, BiomeDef> = {
	salt_signal: {
		id: "salt_signal",
		sectorIndex: 0,
		nameKey: "THEME_SALT_NAME",
		subtitleKey: "THEME_SALT_SUB",
		bossDefId: "reef_leviathan",
		bossPortrait: "assets/images/portrait_abyssal_boss_1797992277899.jpg",
		oceanDeep: "#071524",
		oceanShallow: "#0c253d",
		groundLight: "#3b546d",
		groundDark: "#30475e",
		groundSide: "#1a2b3d",
		mountainTop: "#5c7691",
		mountainSide: "#203245",
		chasmColor: "#040910",
		playerAccent: "#f97316",
		enemyAccent: "#14b8a6",
		structureAccent: "#f8fafc",
		wavePool: [
			"barnacle_stalker",
			"spore_spitter",
			"abyssal_mortar",
			"kelp_binder",
			"volatile_polyp"
		]
	},
	kiln_flood: {
		id: "kiln_flood",
		sectorIndex: 1,
		nameKey: "THEME_KILN_NAME",
		subtitleKey: "THEME_KILN_SUB",
		bossDefId: "monsoon_sovereign",
		bossPortrait: "assets/images/portrait_kiln_boss_1797994141281.jpg",
		oceanDeep: "#0b1e1b",
		oceanShallow: "#13332e",
		groundLight: "#735a48",
		groundDark: "#604a3a",
		groundSide: "#36271d",
		mountainTop: "#947a66",
		mountainSide: "#453327",
		chasmColor: "#0e0a08",
		playerAccent: "#ea7b35",
		enemyAccent: "#34d399",
		structureAccent: "#f5d08a",
		wavePool: [
			"silt_creeper",
			"mud_lobber",
			"storm_heron",
			"clay_crusher",
			"flash_imp"
		]
	},
	railbreaker: {
		id: "railbreaker",
		sectorIndex: 2,
		nameKey: "THEME_RAIL_NAME",
		subtitleKey: "THEME_RAIL_SUB",
		bossDefId: "iron_dreadnought",
		bossPortrait: "assets/images/portrait_rail_boss_1797994140102.jpg",
		oceanDeep: "#0b0e14",
		oceanShallow: "#141a24",
		groundLight: "#4f5c6e",
		groundDark: "#404c5c",
		groundSide: "#1f2632",
		mountainTop: "#6f7e91",
		mountainSide: "#2c3442",
		chasmColor: "#08090c",
		playerAccent: "#eab308",
		enemyAccent: "#ef4444",
		structureAccent: "#e2e8f0",
		wavePool: [
			"scrap_crawler",
			"rivet_gunner",
			"furnace_lobber",
			"magnet_clamp",
			"boiler_bomb"
		]
	}
};
export const SECTOR_THEME_ORDER: ThemeId[] = [
	"salt_signal",
	"kiln_flood",
	"railbreaker"
];
export const SQUAD_DEFS: Record<Exclude<SquadId, 'custom'>, SquadDef> = {
	salt_salvage: {
		id: "salt_salvage",
		themeId: "salt_signal",
		nameKey: "SQUAD_SALT_NAME",
		descKey: "SQUAD_SALT_DESC",
		unitDefIds: [
			"aegis_ram",
			"tidehook",
			"siren_mortar"
		],
		leadPortrait: "assets/images/portrait_aegis_ram_1797992275857.jpg"
	},
	kiln_wardens: {
		id: "kiln_wardens",
		themeId: "kiln_flood",
		nameKey: "SQUAD_KILN_NAME",
		descKey: "SQUAD_KILN_DESC",
		unitDefIds: [
			"kiln_golem",
			"monsoon_weaver",
			"furnace_mortar"
		],
		leadPortrait: "assets/images/portrait_kiln_golem_1797994138562.jpg"
	},
	rail_breakers: {
		id: "rail_breakers",
		themeId: "railbreaker",
		nameKey: "SQUAD_RAIL_NAME",
		descKey: "SQUAD_RAIL_DESC",
		unitDefIds: [
			"rail_shunter",
			"gantry_crane",
			"steam_howitzer"
		],
		leadPortrait: "assets/images/portrait_rail_shunter_1797994140328.jpg"
	}
};
export const WEAPONS: Record<string, WeaponDef> = {
	hydraulic_ram: {
		id: "hydraulic_ram",
		nameKey: "WPN_HYDRAULIC_RAM",
		descKey: "WPN_HYDRAULIC_RAM_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 2,
		pushDistance: 1,
		upgradeDmgBonus: 1,
		upgradePushBonus: 1,
		shopCost: 2
	},
	winch_harpoon: {
		id: "winch_harpoon",
		nameKey: "WPN_WINCH_HARPOON",
		descKey: "WPN_WINCH_HARPOON_DESC",
		delivery: "LINE",
		minRange: 1,
		maxRange: 6,
		damage: 1,
		pushDistance: -2,
		requiresLineOfSight: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: -1,
		shopCost: 2
	},
	sonar_mortar: {
		id: "sonar_mortar",
		nameKey: "WPN_SONAR_MORTAR",
		descKey: "WPN_SONAR_MORTAR_DESC",
		delivery: "ARTILLERY",
		minRange: 2,
		maxRange: 6,
		damage: 1,
		pushDistance: 0,
		aoePushOutward: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 2
	},
	phase_tow: {
		id: "phase_tow",
		nameKey: "WPN_PHASE_TOW",
		descKey: "WPN_PHASE_TOW_DESC",
		delivery: "SWAP",
		minRange: 1,
		maxRange: 4,
		damage: 0,
		pushDistance: 0,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0,
		shopCost: 2
	},
	thermal_lance: {
		id: "thermal_lance",
		nameKey: "WPN_THERMAL_LANCE",
		descKey: "WPN_THERMAL_LANCE_DESC",
		delivery: "LINE",
		minRange: 1,
		maxRange: 5,
		damage: 2,
		pushDistance: 1,
		applyStatus: "FIRE",
		applyTileHazard: "FIRE",
		requiresLineOfSight: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 2
	},
	cryo_buoy: {
		id: "cryo_buoy",
		nameKey: "WPN_CRYO_BUOY",
		descKey: "WPN_CRYO_BUOY_DESC",
		delivery: "ARTILLERY",
		minRange: 2,
		maxRange: 5,
		damage: 0,
		pushDistance: 0,
		applyStatus: "SMOKE",
		applyTileHazard: "SMOKE",
		aoePushOutward: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 2
	},
	repulsor_pulse: {
		id: "repulsor_pulse",
		nameKey: "WPN_REPULSOR_PULSE",
		descKey: "WPN_REPULSOR_PULSE_DESC",
		delivery: "SELF_NOVA",
		minRange: 0,
		maxRange: 0,
		damage: 0,
		pushDistance: 1,
		aoePushOutward: true,
		aoeDamageNeighbors: 1,
		shieldTarget: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 2
	},
	kintsugi_slam: {
		id: "kintsugi_slam",
		nameKey: "WPN_KINTSUGI_SLAM",
		descKey: "WPN_KINTSUGI_SLAM_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 2,
		pushDistance: 1,
		dominoPush: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 1,
		shopCost: 3
	},
	kiln_forge_nova: {
		id: "kiln_forge_nova",
		nameKey: "WPN_KILN_FORGE",
		descKey: "WPN_KILN_FORGE_DESC",
		delivery: "SELF_NOVA",
		minRange: 0,
		maxRange: 0,
		damage: 0,
		pushDistance: 1,
		aoePushOutward: true,
		aoeDamageNeighbors: 1,
		applyStatus: "FIRE",
		shieldTarget: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 2
	},
	tidal_whip: {
		id: "tidal_whip",
		nameKey: "WPN_TIDAL_WHIP",
		descKey: "WPN_TIDAL_WHIP_DESC",
		delivery: "LINE",
		minRange: 1,
		maxRange: 5,
		damage: 1,
		pushDistance: -2,
		applyStatus: "ACID",
		requiresLineOfSight: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: -1,
		shopCost: 2
	},
	talisman_swap: {
		id: "talisman_swap",
		nameKey: "WPN_TALISMAN_SWAP",
		descKey: "WPN_TALISMAN_SWAP_DESC",
		delivery: "SWAP",
		minRange: 1,
		maxRange: 5,
		damage: 0,
		pushDistance: 0,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0,
		shopCost: 2
	},
	ember_kiln: {
		id: "ember_kiln",
		nameKey: "WPN_EMBER_KILN",
		descKey: "WPN_EMBER_KILN_DESC",
		delivery: "ARTILLERY",
		minRange: 2,
		maxRange: 6,
		damage: 1,
		pushDistance: 0,
		applyStatus: "FIRE",
		applyTileHazard: "FIRE",
		aoePushOutward: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 3
	},
	cowcatcher_ram: {
		id: "cowcatcher_ram",
		nameKey: "WPN_COWCATCHER",
		descKey: "WPN_COWCATCHER_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 2,
		pushDistance: 2,
		upgradeDmgBonus: 1,
		upgradePushBonus: 1,
		shopCost: 3
	},
	steam_vent_nova: {
		id: "steam_vent_nova",
		nameKey: "WPN_STEAM_VENT",
		descKey: "WPN_STEAM_VENT_DESC",
		delivery: "SELF_NOVA",
		minRange: 0,
		maxRange: 0,
		damage: 0,
		pushDistance: 1,
		aoePushOutward: true,
		applyStatus: "SMOKE",
		shieldTarget: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 2
	},
	magnetic_hoist: {
		id: "magnetic_hoist",
		nameKey: "WPN_MAGNET_HOIST",
		descKey: "WPN_MAGNET_HOIST_DESC",
		delivery: "LINE",
		minRange: 1,
		maxRange: 6,
		damage: 1,
		pushDistance: -3,
		requiresLineOfSight: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: -1,
		shopCost: 3
	},
	boiler_shell: {
		id: "boiler_shell",
		nameKey: "WPN_BOILER_SHELL",
		descKey: "WPN_BOILER_SHELL_DESC",
		delivery: "ARTILLERY",
		minRange: 2,
		maxRange: 6,
		damage: 2,
		pushDistance: 0,
		aoePushOutward: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 3
	},
	rail_mine_layer: {
		id: "rail_mine_layer",
		nameKey: "WPN_MINE_LAYER",
		descKey: "WPN_MINE_LAYER_DESC",
		delivery: "ARTILLERY",
		minRange: 1,
		maxRange: 5,
		damage: 0,
		pushDistance: 0,
		applyTileHazard: "MINE",
		aoePushOutward: true,
		upgradeDmgBonus: 1,
		upgradePushBonus: 0,
		shopCost: 2
	},
	frost_torpedo: {
		id: "frost_torpedo",
		nameKey: "WPN_FROST_TORPEDO",
		descKey: "WPN_FROST_TORPEDO_DESC",
		delivery: "LINE",
		minRange: 1,
		maxRange: 6,
		damage: 0,
		pushDistance: 1,
		applyStatus: "FROZEN",
		requiresLineOfSight: true,
		upgradeDmgBonus: 0,
		upgradePushBonus: 1,
		shopCost: 3
	},
	enemy_claw: {
		id: "enemy_claw",
		nameKey: "WPN_ENEMY_CLAW",
		descKey: "WPN_ENEMY_CLAW_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 2,
		pushDistance: 0,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_spore_shot: {
		id: "enemy_spore_shot",
		nameKey: "WPN_ENEMY_SPORE",
		descKey: "WPN_ENEMY_SPORE_DESC",
		delivery: "LINE",
		minRange: 1,
		maxRange: 6,
		damage: 1,
		pushDistance: 0,
		applyStatus: "ACID",
		requiresLineOfSight: true,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_coral_lob: {
		id: "enemy_coral_lob",
		nameKey: "WPN_ENEMY_LOB",
		descKey: "WPN_ENEMY_LOB_DESC",
		delivery: "ARTILLERY",
		minRange: 2,
		maxRange: 5,
		damage: 2,
		pushDistance: 0,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_kelp_bind: {
		id: "enemy_kelp_bind",
		nameKey: "WPN_ENEMY_BIND",
		descKey: "WPN_ENEMY_BIND_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 2,
		pushDistance: 0,
		applyStatus: "WEB",
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_polyp_ram: {
		id: "enemy_polyp_ram",
		nameKey: "WPN_ENEMY_POLYP",
		descKey: "WPN_ENEMY_POLYP_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 1,
		pushDistance: 1,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	boss_tidal_cleave: {
		id: "boss_tidal_cleave",
		nameKey: "WPN_BOSS_CLEAVE",
		descKey: "WPN_BOSS_CLEAVE_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 3,
		pushDistance: 1,
		aoeDamageNeighbors: 1,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_silt_bite: {
		id: "enemy_silt_bite",
		nameKey: "WPN_SILT_BITE",
		descKey: "WPN_SILT_BITE_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 2,
		pushDistance: 0,
		applyStatus: "ACID",
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_mud_lob: {
		id: "enemy_mud_lob",
		nameKey: "WPN_MUD_LOB",
		descKey: "WPN_MUD_LOB_DESC",
		delivery: "ARTILLERY",
		minRange: 2,
		maxRange: 5,
		damage: 1,
		pushDistance: 0,
		aoePushOutward: true,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_storm_bolt: {
		id: "enemy_storm_bolt",
		nameKey: "WPN_STORM_BOLT",
		descKey: "WPN_STORM_BOLT_DESC",
		delivery: "LINE",
		minRange: 1,
		maxRange: 6,
		damage: 2,
		pushDistance: 0,
		requiresLineOfSight: true,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_clay_smash: {
		id: "enemy_clay_smash",
		nameKey: "WPN_CLAY_SMASH",
		descKey: "WPN_CLAY_SMASH_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 2,
		pushDistance: 1,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	boss_monsoon_strike: {
		id: "boss_monsoon_strike",
		nameKey: "WPN_BOSS_MONSOON",
		descKey: "WPN_BOSS_MONSOON_DESC",
		delivery: "ARTILLERY",
		minRange: 1,
		maxRange: 5,
		damage: 2,
		pushDistance: 0,
		aoeDamageNeighbors: 1,
		aoePushOutward: true,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_rivet_shot: {
		id: "enemy_rivet_shot",
		nameKey: "WPN_RIVET_SHOT",
		descKey: "WPN_RIVET_SHOT_DESC",
		delivery: "LINE",
		minRange: 1,
		maxRange: 6,
		damage: 2,
		pushDistance: 1,
		requiresLineOfSight: true,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	enemy_furnace_shell: {
		id: "enemy_furnace_shell",
		nameKey: "WPN_FURNACE_SHELL",
		descKey: "WPN_FURNACE_SHELL_DESC",
		delivery: "ARTILLERY",
		minRange: 2,
		maxRange: 5,
		damage: 2,
		pushDistance: 0,
		applyStatus: "FIRE",
		applyTileHazard: "FIRE",
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	},
	boss_iron_ram: {
		id: "boss_iron_ram",
		nameKey: "WPN_BOSS_IRON",
		descKey: "WPN_BOSS_IRON_DESC",
		delivery: "MELEE",
		minRange: 1,
		maxRange: 1,
		damage: 3,
		pushDistance: 2,
		aoeDamageNeighbors: 1,
		upgradeDmgBonus: 0,
		upgradePushBonus: 0
	}
};
export const STARTER_UNLOCKED_UNIT_IDS: string[] = [
	"aegis_ram",
	"tidehook",
	"siren_mortar"
];
export const ALL_PLAYER_UNIT_IDS: string[] = [
	"aegis_ram",
	"tidehook",
	"siren_mortar",
	"kiln_golem",
	"monsoon_weaver",
	"furnace_mortar",
	"rail_shunter",
	"gantry_crane",
	"steam_howitzer"
];
export const PLAYER_UNIT_DEFS: Record<string, UnitDef> = {
	aegis_ram: {
		id: "aegis_ram",
		nameKey: "UNIT_AEGIS_NAME",
		roleKey: "UNIT_AEGIS_ROLE",
		themeId: "salt_signal",
		unlockCost: 0,
		maxHp: 3,
		moveRange: 3,
		armor: true,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["hydraulic_ram", "repulsor_pulse"],
		portraitPath: "assets/images/portrait_aegis_ram_1797992275857.jpg"
	},
	tidehook: {
		id: "tidehook",
		nameKey: "UNIT_TIDEHOOK_NAME",
		roleKey: "UNIT_TIDEHOOK_ROLE",
		themeId: "salt_signal",
		unlockCost: 0,
		maxHp: 3,
		moveRange: 4,
		armor: false,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["winch_harpoon", "phase_tow"],
		portraitPath: "assets/images/portrait_tidehook_1797992277051.jpg"
	},
	siren_mortar: {
		id: "siren_mortar",
		nameKey: "UNIT_SIREN_NAME",
		roleKey: "UNIT_SIREN_ROLE",
		themeId: "salt_signal",
		unlockCost: 0,
		maxHp: 2,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["sonar_mortar", "cryo_buoy"],
		portraitPath: "assets/images/portrait_siren_mortar_1797992276950.jpg"
	},
	kiln_golem: {
		id: "kiln_golem",
		nameKey: "UNIT_KILN_GOLEM_NAME",
		roleKey: "UNIT_KILN_GOLEM_ROLE",
		themeId: "kiln_flood",
		unlockCost: 40,
		maxHp: 4,
		moveRange: 3,
		armor: true,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["kintsugi_slam", "kiln_forge_nova"],
		portraitPath: "assets/images/portrait_kiln_golem_1797994138562.jpg"
	},
	monsoon_weaver: {
		id: "monsoon_weaver",
		nameKey: "UNIT_WEAVER_NAME",
		roleKey: "UNIT_WEAVER_ROLE",
		themeId: "kiln_flood",
		unlockCost: 50,
		maxHp: 3,
		moveRange: 4,
		armor: false,
		flying: true,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["tidal_whip", "talisman_swap"],
		portraitPath: "assets/images/portrait_kiln_weaver_1797994142600.jpg"
	},
	furnace_mortar: {
		id: "furnace_mortar",
		nameKey: "UNIT_FURNACE_NAME",
		roleKey: "UNIT_FURNACE_ROLE",
		themeId: "kiln_flood",
		unlockCost: 45,
		maxHp: 3,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["ember_kiln", "cryo_buoy"],
		portraitPath: "assets/images/portrait_siren_mortar_1797992276950.jpg"
	},
	rail_shunter: {
		id: "rail_shunter",
		nameKey: "UNIT_SHUNTER_NAME",
		roleKey: "UNIT_SHUNTER_ROLE",
		themeId: "railbreaker",
		unlockCost: 60,
		maxHp: 4,
		moveRange: 3,
		armor: true,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["cowcatcher_ram", "steam_vent_nova"],
		portraitPath: "assets/images/portrait_rail_shunter_1797994140328.jpg"
	},
	gantry_crane: {
		id: "gantry_crane",
		nameKey: "UNIT_GANTRY_NAME",
		roleKey: "UNIT_GANTRY_ROLE",
		themeId: "railbreaker",
		unlockCost: 55,
		maxHp: 3,
		moveRange: 4,
		armor: false,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["magnetic_hoist", "phase_tow"],
		portraitPath: "assets/images/portrait_tidehook_1797992277051.jpg"
	},
	steam_howitzer: {
		id: "steam_howitzer",
		nameKey: "UNIT_HOWITZER_NAME",
		roleKey: "UNIT_HOWITZER_ROLE",
		themeId: "railbreaker",
		unlockCost: 65,
		maxHp: 3,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 0,
		weaponIds: ["boiler_shell", "rail_mine_layer"],
		portraitPath: "assets/images/portrait_aegis_ram_1797992275857.jpg"
	}
};
export const ENEMY_DEFS: Record<string, UnitDef> = {
	barnacle_stalker: {
		id: "barnacle_stalker",
		nameKey: "ENEMY_STALKER_NAME",
		roleKey: "ENEMY_STALKER_ROLE",
		maxHp: 2,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 10,
		weaponIds: ["enemy_claw"]
	},
	spore_spitter: {
		id: "spore_spitter",
		nameKey: "ENEMY_SPITTER_NAME",
		roleKey: "ENEMY_SPITTER_ROLE",
		maxHp: 2,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 20,
		weaponIds: ["enemy_spore_shot"]
	},
	abyssal_mortar: {
		id: "abyssal_mortar",
		nameKey: "ENEMY_MORTAR_NAME",
		roleKey: "ENEMY_MORTAR_ROLE",
		maxHp: 3,
		moveRange: 2,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 30,
		weaponIds: ["enemy_coral_lob"]
	},
	kelp_binder: {
		id: "kelp_binder",
		nameKey: "ENEMY_BINDER_NAME",
		roleKey: "ENEMY_BINDER_ROLE",
		maxHp: 3,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 15,
		weaponIds: ["enemy_kelp_bind"]
	},
	volatile_polyp: {
		id: "volatile_polyp",
		nameKey: "ENEMY_POLYP_NAME",
		roleKey: "ENEMY_POLYP_ROLE",
		maxHp: 2,
		moveRange: 3,
		armor: false,
		flying: true,
		massive: false,
		explodeOnDeath: true,
		explodeOnAnyDeath: false,
		priority: 25,
		weaponIds: ["enemy_polyp_ram"]
	},
	reef_leviathan: {
		id: "reef_leviathan",
		nameKey: "ENEMY_BOSS_NAME",
		roleKey: "ENEMY_BOSS_ROLE",
		maxHp: 6,
		moveRange: 2,
		armor: true,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 5,
		weaponIds: ["boss_tidal_cleave"],
		portraitPath: "assets/images/portrait_abyssal_boss_1797992277899.jpg"
	},
	silt_creeper: {
		id: "silt_creeper",
		nameKey: "ENEMY_SILT_NAME",
		roleKey: "ENEMY_SILT_ROLE",
		maxHp: 3,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 12,
		weaponIds: ["enemy_silt_bite"]
	},
	mud_lobber: {
		id: "mud_lobber",
		nameKey: "ENEMY_MUD_NAME",
		roleKey: "ENEMY_MUD_ROLE",
		maxHp: 3,
		moveRange: 2,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 28,
		weaponIds: ["enemy_mud_lob"]
	},
	storm_heron: {
		id: "storm_heron",
		nameKey: "ENEMY_HERON_NAME",
		roleKey: "ENEMY_HERON_ROLE",
		maxHp: 2,
		moveRange: 4,
		armor: false,
		flying: true,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 18,
		weaponIds: ["enemy_storm_bolt"]
	},
	clay_crusher: {
		id: "clay_crusher",
		nameKey: "ENEMY_CLAY_NAME",
		roleKey: "ENEMY_CLAY_ROLE",
		maxHp: 4,
		moveRange: 2,
		armor: true,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 14,
		weaponIds: ["enemy_clay_smash"]
	},
	flash_imp: {
		id: "flash_imp",
		nameKey: "ENEMY_IMP_NAME",
		roleKey: "ENEMY_IMP_ROLE",
		maxHp: 2,
		moveRange: 4,
		armor: false,
		flying: true,
		massive: false,
		explodeOnDeath: true,
		explodeOnAnyDeath: false,
		priority: 22,
		weaponIds: ["enemy_polyp_ram"]
	},
	monsoon_sovereign: {
		id: "monsoon_sovereign",
		nameKey: "ENEMY_KILN_BOSS_NAME",
		roleKey: "ENEMY_KILN_BOSS_ROLE",
		maxHp: 7,
		moveRange: 3,
		armor: false,
		flying: true,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 5,
		weaponIds: ["boss_monsoon_strike"],
		portraitPath: "assets/images/portrait_kiln_boss_1797994141281.jpg"
	},
	scrap_crawler: {
		id: "scrap_crawler",
		nameKey: "ENEMY_SCRAP_NAME",
		roleKey: "ENEMY_SCRAP_ROLE",
		maxHp: 3,
		moveRange: 4,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 10,
		weaponIds: ["enemy_claw"]
	},
	rivet_gunner: {
		id: "rivet_gunner",
		nameKey: "ENEMY_RIVET_NAME",
		roleKey: "ENEMY_RIVET_ROLE",
		maxHp: 3,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 20,
		weaponIds: ["enemy_rivet_shot"]
	},
	furnace_lobber: {
		id: "furnace_lobber",
		nameKey: "ENEMY_FURNACE_LOB_NAME",
		roleKey: "ENEMY_FURNACE_LOB_ROLE",
		maxHp: 3,
		moveRange: 2,
		armor: true,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 30,
		weaponIds: ["enemy_furnace_shell"]
	},
	magnet_clamp: {
		id: "magnet_clamp",
		nameKey: "ENEMY_CLAMP_NAME",
		roleKey: "ENEMY_CLAMP_ROLE",
		maxHp: 4,
		moveRange: 3,
		armor: true,
		flying: false,
		massive: false,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 15,
		weaponIds: ["enemy_kelp_bind"]
	},
	boiler_bomb: {
		id: "boiler_bomb",
		nameKey: "ENEMY_BOILER_NAME",
		roleKey: "ENEMY_BOILER_ROLE",
		maxHp: 2,
		moveRange: 3,
		armor: false,
		flying: false,
		massive: false,
		explodeOnDeath: true,
		explodeOnAnyDeath: true,
		priority: 25,
		weaponIds: ["enemy_polyp_ram"]
	},
	iron_dreadnought: {
		id: "iron_dreadnought",
		nameKey: "ENEMY_RAIL_BOSS_NAME",
		roleKey: "ENEMY_RAIL_BOSS_ROLE",
		maxHp: 8,
		moveRange: 2,
		armor: true,
		flying: false,
		massive: true,
		explodeOnDeath: false,
		explodeOnAnyDeath: false,
		priority: 5,
		weaponIds: ["boss_iron_ram"],
		portraitPath: "assets/images/portrait_rail_boss_1797994140102.jpg"
	}
};
export const REWARD_WEAPON_POOL: string[] = [
	"thermal_lance",
	"cryo_buoy",
	"repulsor_pulse",
	"phase_tow",
	"frost_torpedo",
	"rail_mine_layer",
	"kintsugi_slam",
	"ember_kiln"
];
export const ARMORY_SHOP_WEAPONS: string[] = [
	"thermal_lance",
	"frost_torpedo",
	"rail_mine_layer",
	"kintsugi_slam",
	"ember_kiln",
	"cryo_buoy"
];
export const SECTOR_RELICS: Record<SectorRelicId, SectorRelicDef> = {
	SEAWALL_CAPACITOR: {
		id: "SEAWALL_CAPACITOR",
		nameKey: "RELIC_SEAWALL_NAME",
		descKey: "RELIC_SEAWALL_DESC"
	},
	KILN_FORGING: {
		id: "KILN_FORGING",
		nameKey: "RELIC_KILN_NAME",
		descKey: "RELIC_KILN_DESC"
	},
	OVERDRIVE_PISTONS: {
		id: "OVERDRIVE_PISTONS",
		nameKey: "RELIC_PISTON_NAME",
		descKey: "RELIC_PISTON_DESC"
	}
};
export const ACHIEVEMENTS: AchievementDef[] = [
	{
		id: "first_victory",
		nameKey: "ACH_FIRST_WIN",
		descKey: "ACH_FIRST_WIN_DESC"
	},
	{
		id: "gravity_wins",
		nameKey: "ACH_GRAVITY",
		descKey: "ACH_GRAVITY_DESC"
	},
	{
		id: "perfect_sector",
		nameKey: "ACH_PERFECT",
		descKey: "ACH_PERFECT_DESC"
	},
	{
		id: "bonus_hunter",
		nameKey: "ACH_BONUS",
		descKey: "ACH_BONUS_DESC"
	},
	{
		id: "sector_salt",
		nameKey: "ACH_SALT_BOSS",
		descKey: "ACH_SALT_BOSS_DESC"
	},
	{
		id: "sector_kiln",
		nameKey: "ACH_KILN_BOSS",
		descKey: "ACH_KILN_BOSS_DESC"
	},
	{
		id: "sector_rail",
		nameKey: "ACH_RAIL_BOSS",
		descKey: "ACH_RAIL_BOSS_DESC"
	},
	{
		id: "grand_campaign",
		nameKey: "ACH_CAMPAIGN",
		descKey: "ACH_CAMPAIGN_DESC"
	},
	{
		id: "hard_victor",
		nameKey: "ACH_HARD",
		descKey: "ACH_HARD_DESC"
	},
	{
		id: "ironman_legend",
		nameKey: "ACH_IRONMAN",
		descKey: "ACH_IRONMAN_DESC"
	},
	{
		id: "veteran_ace",
		nameKey: "ACH_ACE",
		descKey: "ACH_ACE_DESC"
	},
	{
		id: "fifty_kills",
		nameKey: "ACH_HUNTER",
		descKey: "ACH_HUNTER_DESC"
	},
	{
		id: "endless_wave_5",
		nameKey: "ACH_ENDLESS_5",
		descKey: "ACH_ENDLESS_5_DESC"
	},
	{
		id: "endless_wave_10",
		nameKey: "ACH_ENDLESS_10",
		descKey: "ACH_ENDLESS_10_DESC"
	},
	{
		id: "remnant_hoarder",
		nameKey: "ACH_HOARDER",
		descKey: "ACH_HOARDER_DESC"
	},
	{
		id: "cosmic_awakening",
		nameKey: "ACH_COSMIC",
		descKey: "ACH_COSMIC_DESC"
	}
];
