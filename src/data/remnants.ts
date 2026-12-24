import { AncientRemnantId, Locale, RemnantRarity, ThemeId } from '../core/types';
import { SeededRng } from '../core/rng';

export interface RemnantEffects {
  flatWeaponDmg?: number;
  meleeBonusDmg?: number;
  lineBonusDmg?: number;
  artilleryBonusDmg?: number;
  statusTargetBonusDmg?: number;
  bumpBonusDmg?: number;
  pushBonus?: number;
  maxHpBonus?: number;
  moveRangeBonus?: number;
  turn1MoveBonus?: number;
  structureShieldCount?: number;
  startUnitShieldCount?: number;
  grantArmor?: boolean;
  grantFlying?: boolean;
  repairGrantsShield?: boolean;
  repairHealBonus?: number;
  envKillHealIntegrity?: number;
  killHealSelf?: number;
  killGrantShield?: boolean;
  turnStartRegen?: number;
  weaponApplyFire?: boolean;
  weaponApplyAcid?: boolean;
  bonusCoresOnWin?: number;
  bonusShardsOnWin?: number;
  maxIntegrityBonus?: number;
  enemySpawnDmg?: number;
  auraAdjacentEnemyDmg?: number;
  // Rule-bending synergies
  overkillSplashDmg?: number;
  pushLeavesHazard?: 'FIRE' | 'ACID' | 'MINE';
  bumpChainsDomino?: boolean;
  killGrantsBonusMove?: boolean;
  statusSpreadOnDeath?: boolean;
  friendlyFireBonusDmg?: number;
  swapAppliesAcid?: boolean;
  shieldReflectDmg?: number;
}

export interface AggregatedRemnantEffects {
  flatWeaponDmg: number;
  meleeBonusDmg: number;
  lineBonusDmg: number;
  artilleryBonusDmg: number;
  statusTargetBonusDmg: number;
  bumpBonusDmg: number;
  pushBonus: number;
  maxHpBonus: number;
  moveRangeBonus: number;
  turn1MoveBonus: number;
  structureShieldCount: number;
  startUnitShieldCount: number;
  grantArmor: boolean;
  grantFlying: boolean;
  repairGrantsShield: boolean;
  repairHealBonus: number;
  envKillHealIntegrity: number;
  killHealSelf: number;
  killGrantShield: boolean;
  turnStartRegen: number;
  weaponApplyFire: boolean;
  weaponApplyAcid: boolean;
  bonusCoresOnWin: number;
  bonusShardsOnWin: number;
  maxIntegrityBonus: number;
  enemySpawnDmg: number;
  auraAdjacentEnemyDmg: number;
  // Rule-bending synergies
  overkillSplashDmg: number;
  pushLeavesHazard: 'NONE' | 'FIRE' | 'ACID' | 'MINE';
  bumpChainsDomino: boolean;
  killGrantsBonusMove: boolean;
  statusSpreadOnDeath: boolean;
  friendlyFireBonusDmg: number;
  swapAppliesAcid: boolean;
  shieldReflectDmg: number;
}

export interface RarityMeta {
  id: RemnantRarity;
  labelEn: string;
  labelTh: string;
  hex: string;
  borderClass: string;
  bgClass: string;
  textClass: string;
  glowRgba: string;
  buyCostCores: number;
  sellCores: number;
  sellShards: number;
  baseWeight: number;
}

export interface AncientRemnantDef {
  id: AncientRemnantId;
  rarity: RemnantRarity;
  themeId: ThemeId;
  nameKey: string;
  descKey: string;
  buffShortKey: string;
  nameEn: string;
  nameTh: string;
  descEn: string;
  descTh: string;
  shortEn: string;
  shortTh: string;
  buyCostCores: number;
  sellCores: number;
  sellShards: number;
  effects: RemnantEffects;
}

interface RawRemnantSeed {
  id: AncientRemnantId;
  rarity: RemnantRarity;
  themeId: ThemeId;
  nameEn: string;
  nameTh: string;
  legacyNameKey?: string;
  legacyDescKey?: string;
  legacyShortKey?: string;
  customBuyCores?: number;
  customSellCores?: number;
  customSellShards?: number;
  effects: RemnantEffects;
}

export const RARITY_ORDER: RemnantRarity[] = [
	"COMMON",
	"RARE",
	"EPIC",
	"LEGEND",
	"COSMIC_GOD"
];
export const RARITY_META: Record<RemnantRarity, RarityMeta> = {
	COMMON: {
		id: "COMMON",
		labelEn: "Common",
		labelTh: "ทั่วไป (Common)",
		hex: "#cbd5e1",
		borderClass: "border-[#64748b]/70",
		bgClass: "bg-[#0f1d2c]",
		textClass: "text-[#cbd5e1]",
		glowRgba: "rgba(203, 213, 225, 0.55)",
		buyCostCores: 2,
		sellCores: 1,
		sellShards: 15,
		baseWeight: 48
	},
	RARE: {
		id: "RARE",
		labelEn: "Rare",
		labelTh: "หายาก (Rare)",
		hex: "#38bdf8",
		borderClass: "border-[#38bdf8]/75",
		bgClass: "bg-[#0b2033]",
		textClass: "text-[#7dd3fc]",
		glowRgba: "rgba(56, 189, 248, 0.65)",
		buyCostCores: 3,
		sellCores: 2,
		sellShards: 25,
		baseWeight: 30
	},
	EPIC: {
		id: "EPIC",
		labelEn: "Epic",
		labelTh: "มหากาพย์ (Epic)",
		hex: "#c084fc",
		borderClass: "border-[#c084fc]/80",
		bgClass: "bg-[#1d1430]",
		textClass: "text-[#d8b4fe]",
		glowRgba: "rgba(192, 132, 252, 0.7)",
		buyCostCores: 5,
		sellCores: 3,
		sellShards: 45,
		baseWeight: 14
	},
	LEGEND: {
		id: "LEGEND",
		labelEn: "Legend",
		labelTh: "ตำนาน (Legend)",
		hex: "#fbbf24",
		borderClass: "border-[#fbbf24]/85",
		bgClass: "bg-[#261c0a]",
		textClass: "text-[#fde047]",
		glowRgba: "rgba(251, 191, 36, 0.78)",
		buyCostCores: 7,
		sellCores: 4,
		sellShards: 75,
		baseWeight: 6
	},
	COSMIC_GOD: {
		id: "COSMIC_GOD",
		labelEn: "Cosmic-God",
		labelTh: "เทพจักรวาล (Cosmic-God)",
		hex: "#fb7185",
		borderClass: "border-[#f43f5e]",
		bgClass: "bg-[#2a0f22]",
		textClass: "text-[#fda4af]",
		glowRgba: "rgba(244, 63, 94, 0.88)",
		buyCostCores: 10,
		sellCores: 6,
		sellShards: 120,
		baseWeight: 2
	}
};
function buildEffectTexts(effects: RemnantEffects) {
	const partsEn: string[] = [];
	const partsTh: string[] = [];
	const shortPartsEn: string[] = [];
	const shortPartsTh: string[] = [];
	const pushPart = (en: string, th: string, sEn: string, sTh: string) => {
		partsEn.push(en);
		partsTh.push(th);
		shortPartsEn.push(sEn);
		shortPartsTh.push(sTh);
	};
	if (effects.flatWeaponDmg) pushPart(`All player weapons deal +${effects.flatWeaponDmg} DMG.`, `อาวุธของทีมทั้งหมดโจมตีแรงขึ้น +${effects.flatWeaponDmg} DMG`, `+${effects.flatWeaponDmg} DMG`, `+${effects.flatWeaponDmg} DMG`);
	if (effects.meleeBonusDmg) pushPart(`Melee attacks deal +${effects.meleeBonusDmg} extra DMG.`, `โจมตีระยะประชิดแรงขึ้น +${effects.meleeBonusDmg} DMG`, `+${effects.meleeBonusDmg} Melee`, `+${effects.meleeBonusDmg} ประชิด`);
	if (effects.lineBonusDmg) pushPart(`Line attacks deal +${effects.lineBonusDmg} extra DMG.`, `อาวุธยิงเส้นตรงแรงขึ้น +${effects.lineBonusDmg} DMG`, `+${effects.lineBonusDmg} Line`, `+${effects.lineBonusDmg} เส้นตรง`);
	if (effects.artilleryBonusDmg) pushPart(`Artillery & Nova attacks deal +${effects.artilleryBonusDmg} extra DMG.`, `ปืนใหญ่และคลื่นกระแทกแรงขึ้น +${effects.artilleryBonusDmg} DMG`, `+${effects.artilleryBonusDmg} Artil`, `+${effects.artilleryBonusDmg} ปืนใหญ่`);
	if (effects.statusTargetBonusDmg) pushPart(`Deal +${effects.statusTargetBonusDmg} DMG to enemies with Fire, Acid, or Web.`, `โจมตีศัตรูที่ติดไฟ กรด หรือใยแรงขึ้น +${effects.statusTargetBonusDmg} DMG`, `+${effects.statusTargetBonusDmg} vs Status`, `+${effects.statusTargetBonusDmg} ติดสถานะ`);
	if (effects.bumpBonusDmg) pushPart(`Collision Bump damage deals +${effects.bumpBonusDmg} extra DMG.`, `ดาเมจการชน (Bump) ทุกชนิดแรงขึ้น +${effects.bumpBonusDmg} DMG`, `+${effects.bumpBonusDmg} Bump`, `+${effects.bumpBonusDmg} ชน`);
	if (effects.pushBonus) pushPart(`All Push & Pull weapons gain +${effects.pushBonus} distance.`, `อาวุธผลักและดึงเพิ่มระยะ +${effects.pushBonus} ช่อง`, `+${effects.pushBonus} Push`, `+${effects.pushBonus} ผลัก`);
	if (effects.maxHpBonus) pushPart(`All squad units deploy with +${effects.maxHpBonus} Max HP.`, `ยูนิตทั้งทีมได้รับ +${effects.maxHpBonus} Max HP`, `+${effects.maxHpBonus} HP`, `+${effects.maxHpBonus} HP`);
	if (effects.moveRangeBonus) pushPart(`All squad units gain +${effects.moveRangeBonus} Movement range.`, `ยูนิตทั้งทีมเดินไกลขึ้น +${effects.moveRangeBonus} ช่องถาวร`, `+${effects.moveRangeBonus} Move`, `+${effects.moveRangeBonus} เดิน`);
	if (effects.turn1MoveBonus) pushPart(`All squad units gain +${effects.turn1MoveBonus} Movement on Turn 1.`, `ยูนิตทั้งทีมเดินไกลขึ้น +${effects.turn1MoveBonus} ช่องในเทิร์นที่ 1`, `+${effects.turn1MoveBonus} MV(T1)`, `+${effects.turn1MoveBonus} เดิน(T1)`);
	if (effects.structureShieldCount) pushPart(`+${effects.structureShieldCount} protected structure(s) start with an Energy Shield.`, `หอสัญญาณ +${effects.structureShieldCount} แห่งเริ่มฉากพร้อมโล่พลังงาน`, `+${effects.structureShieldCount} Grid Shd`, `+${effects.structureShieldCount} โล่หอ`);
	if (effects.startUnitShieldCount) pushPart(`${effects.startUnitShieldCount >= 3 ? "All 3 squad units" : `${effects.startUnitShieldCount} squad unit(s)`} start battle with an Energy Shield.`, `${effects.startUnitShieldCount >= 3 ? "ยูนิตทั้ง 3 ตัว" : `ยูนิต ${effects.startUnitShieldCount} ตัว`}เริ่มฉากพร้อมโล่พลังงาน`, `${effects.startUnitShieldCount >= 3 ? "Team" : `+${effects.startUnitShieldCount}`} Shield`, `โล่เริ่ม +${effects.startUnitShieldCount}`);
	if (effects.grantArmor) pushPart(`All squad units gain Armor (-1 incoming weapon DMG).`, `ยูนิตทั้งทีมได้รับเกราะ Armor (ลดดาเมจอาวุธ -1)`, `Squad Armor`, `เกราะทั้งทีม`);
	if (effects.grantFlying) pushPart(`All squad units gain Flight (immune to Water & Chasms).`, `ยูนิตทั้งทีมบินได้ (ข้ามน้ำและเหวโดยไม่จม)`, `Squad Flight`, `บินได้ทั้งทีม`);
	if (effects.repairGrantsShield) pushPart(`Using Repair also grants an Energy Shield.`, `คำสั่งซ่อมแซม (Repair) จะมอบโล่พลังงานทันที`, `Repair+Shd`, `ซ่อม+โล่`);
	if (effects.repairHealBonus) pushPart(`Repair heals +${effects.repairHealBonus} extra HP.`, `ซ่อมแซมฟื้นฟู HP เพิ่มขึ้นอีก +${effects.repairHealBonus}`, `+${effects.repairHealBonus} Repair`, `ซ่อม+${effects.repairHealBonus}`);
	if (effects.envKillHealIntegrity) pushPart(`Environmental kills restore +1 Grid Integrity (up to ${effects.envKillHealIntegrity}×/battle).`, `ฆ่าศัตรูด้วยสภาพแวดล้อมฟื้นพลังงานหอ +1 (${effects.envKillHealIntegrity} ครั้ง/ฉาก)`, `Env+${effects.envKillHealIntegrity} Grid`, `สิ่งแวดล้อม+${effects.envKillHealIntegrity} หอ`);
	if (effects.killHealSelf) pushPart(`Killing an enemy heals the attacker by +${effects.killHealSelf} HP.`, `เมื่อสังหารศัตรู ผู้โจมตีฟื้นฟู +${effects.killHealSelf} HP`, `Kill+${effects.killHealSelf} HP`, `ฆ่า+${effects.killHealSelf} HP`);
	if (effects.killGrantShield) pushPart(`Killing an enemy grants the attacker an Energy Shield.`, `เมื่อสังหารศัตรู ผู้โจมตีได้รับโล่พลังงานทันที`, `Kill+Shield`, `ฆ่า+โล่`);
	if (effects.turnStartRegen) pushPart(`All living squad units regenerate +${effects.turnStartRegen} HP each turn.`, `ยูนิตที่รอดชีวิตฟื้นฟู +${effects.turnStartRegen} HP ทุกต้นเทิร์น`, `+${effects.turnStartRegen} Regen/T`, `ฟื้น+${effects.turnStartRegen}/เทิร์น`);
	if (effects.weaponApplyFire) pushPart(`Player weapon hits ignite enemies with Fire.`, `การโจมตีด้วยอาวุธของทีมทำให้ศัตรูติดไฟทันที`, `Hits: Fire`, `ตีติดไฟ`);
	if (effects.weaponApplyAcid) pushPart(`Player weapon hits corrode enemies with Acid (2× DMG).`, `การโจมตีด้วยอาวุธของทีมทำให้ศัตรูติดกรด (รับดาเมจ ×2)`, `Hits: Acid`, `ตีติดกรด`);
	if (effects.enemySpawnDmg) pushPart(`Newly emerging enemies take ${effects.enemySpawnDmg} DMG immediately on spawn.`, `ศัตรูที่โผล่ขึ้นมาใหม่รับดาเมจทันที ${effects.enemySpawnDmg} DMG`, `Spawn ${effects.enemySpawnDmg} DMG`, `เกิดโดน ${effects.enemySpawnDmg}`);
	if (effects.auraAdjacentEnemyDmg) pushPart(`Enemies adjacent to squad units take ${effects.auraAdjacentEnemyDmg} DMG at turn end.`, `ศัตรูที่อยู่ติดยูนิตทีมรับดาเมจออร่า ${effects.auraAdjacentEnemyDmg} DMG เมื่อจบเทิร์น`, `Aura ${effects.auraAdjacentEnemyDmg} DMG`, `ออร่า ${effects.auraAdjacentEnemyDmg}`);
	if (effects.maxIntegrityBonus) pushPart(`Increases Max Beacon Grid Integrity by +${effects.maxIntegrityBonus}.`, `เพิ่มพลังงานหอสัญญาณสูงสุด +${effects.maxIntegrityBonus}`, `+${effects.maxIntegrityBonus} Max Grid`, `+${effects.maxIntegrityBonus} หอสูงสุด`);
	if (effects.bonusCoresOnWin) pushPart(`Gain +${effects.bonusCoresOnWin} extra Reactor Core(s) after every victory.`, `รับคอร์พลังงานเพิ่ม +${effects.bonusCoresOnWin} ทุกครั้งที่ชนะด่าน`, `+${effects.bonusCoresOnWin} Core/Win`, `+${effects.bonusCoresOnWin} คอร์/ด่าน`);
	if (effects.bonusShardsOnWin) pushPart(`Gain +${effects.bonusShardsOnWin} extra Salvage Shards after every victory.`, `รับ Shards เพิ่ม +${effects.bonusShardsOnWin} ทุกครั้งที่ชนะด่าน`, `+${effects.bonusShardsOnWin} Shards`, `+${effects.bonusShardsOnWin} Shards`);
	if (effects.overkillSplashDmg) pushPart(`SYNERGY: Lethal overkill splashes +${effects.overkillSplashDmg} DMG to adjacent enemies.`, `SYNERGY: ดาเมจส่วนเกินเมื่อสังหารจะสาดใส่ศัตรูรอบข้าง +${effects.overkillSplashDmg} DMG`, `Overkill +${effects.overkillSplashDmg}`, `สาดส่วนเกิน +${effects.overkillSplashDmg}`);
	if (effects.pushLeavesHazard) {
		const hEn = effects.pushLeavesHazard === 'MINE' ? 'an explosive Mine' : effects.pushLeavesHazard === 'ACID' ? 'an Acid pool' : 'Fire';
		const hTh = effects.pushLeavesHazard === 'MINE' ? 'ทุ่นระเบิด' : effects.pushLeavesHazard === 'ACID' ? 'บ่อกรด' : 'กองไฟ';
		pushPart(`SYNERGY: Pushing/pulling enemies leaves ${hEn} on their vacated tile.`, `SYNERGY: การผลัก/ดึงศัตรูจะทิ้ง${hTh}ไว้บนช่องเดิม`, `Push→${effects.pushLeavesHazard}`, `ผลักทิ้ง${hTh}`);
	}
	if (effects.bumpChainsDomino) pushPart(`SYNERGY: All player pushes become Domino chains (bumped units shove the next unit).`, `SYNERGY: การผลักทั้งหมดกลายเป็นลูกโซ่โดมิโน (ชนแล้วดันตัวหลังต่อ)`, `Domino Push`, `ผลักโดมิโน`);
	if (effects.killGrantsBonusMove) pushPart(`SYNERGY: Scoring a kill resets that unit's Move for hit-and-run repositioning.`, `SYNERGY: สังหารศัตรูได้จะรีเซ็ตระยะเดินของยูนิตนั้นเพื่อถอยฉากทันที`, `Kill→Re-Move`, `ฆ่า→เดินต่อ`);
	if (effects.statusSpreadOnDeath) pushPart(`SYNERGY: Enemies dying with Fire or Acid spread those statuses to adjacent enemies.`, `SYNERGY: ศัตรูที่ตายขณะติดไฟหรือกรดจะแพร่สถานะนั้นสู่ศัตรูรอบข้าง`, `Status Contagion`, `แพร่สถานะ`);
	if (effects.friendlyFireBonusDmg) pushPart(`SYNERGY: Enemy-on-enemy Friendly Fire deals +${effects.friendlyFireBonusDmg} bonus DMG.`, `SYNERGY: ศัตรูที่ถูกผลักให้ยิงพวกเดียวกันเองจะทำดาเมจเพิ่ม +${effects.friendlyFireBonusDmg} DMG`, `FF +${effects.friendlyFireBonusDmg} DMG`, `ยิงพวกเอง +${effects.friendlyFireBonusDmg}`);
	if (effects.swapAppliesAcid) pushPart(`SYNERGY: Swap weapons deal 1 DMG & corrode swapped enemies with Acid.`, `SYNERGY: อาวุธสลับตำแหน่งทำ 1 DMG และสาดกรดใส่ศัตรูที่ถูกสลับทันที`, `Swap→Acid`, `สลับ→กรด`);
	if (effects.shieldReflectDmg) pushPart(`SYNERGY: When a squad Shield absorbs a hit, reflect ${effects.shieldReflectDmg} DMG back to the attacker.`, `SYNERGY: เมื่อโล่พลังงานของทีมรับดาเมจ จะสะท้อนกลับ ${effects.shieldReflectDmg} DMG ใส่ผู้โจมตี`, `Reflect ${effects.shieldReflectDmg}`, `สะท้อนโล่ ${effects.shieldReflectDmg}`);
	return {
		descEn: partsEn.join(" "),
		descTh: partsTh.join(" · "),
		shortEn: shortPartsEn.slice(0, 2).join(" · "),
		shortTh: shortPartsTh.slice(0, 2).join(" · ")
	};
}
const RAW_REMNANTS: RawRemnantSeed[] = [
	{
		id: "CHRONO_BAROMETER",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Chrono Barometer",
		nameTh: "บารอมิเตอร์กาลเวลา",
		legacyNameKey: "REM_CHRONO_NAME",
		legacyDescKey: "REM_CHRONO_DESC",
		legacyShortKey: "REM_CHRONO_SHORT",
		customBuyCores: 2,
		customSellCores: 1,
		customSellShards: 20,
		effects: { turn1MoveBonus: 1 }
	},
	{
		id: "TIDAL_PRISM",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Tidal Prism",
		nameTh: "ปริซึมกระแสน้ำ",
		legacyNameKey: "REM_PRISM_NAME",
		legacyDescKey: "REM_PRISM_DESC",
		legacyShortKey: "REM_PRISM_SHORT",
		customBuyCores: 2,
		customSellCores: 1,
		customSellShards: 20,
		effects: { repairGrantsShield: true }
	},
	{
		id: "BRASS_RIVET_TAG",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Brass Rivet Tag",
		nameTh: "ป้ายหมุดทองเหลือง",
		effects: { maxHpBonus: 1 }
	},
	{
		id: "SALT_CRYSTAL_VIAL",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Salt Crystal Vial",
		nameTh: "ขวดผลึกเกลือทะเล",
		effects: { repairHealBonus: 1 }
	},
	{
		id: "KILN_ASH_CHARM",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Kiln Ash Charm",
		nameTh: "เครื่องรางเถ้าเตาเผา",
		effects: { statusTargetBonusDmg: 1 }
	},
	{
		id: "COPPER_SEXTANT",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Copper Sextant",
		nameTh: "เซกซ์แทนต์ทองแดง",
		effects: { lineBonusDmg: 1 }
	},
	{
		id: "IRON_SPIKE_PIN",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Iron Spike Pin",
		nameTh: "หมุดรางเหล็กกล้า",
		effects: { meleeBonusDmg: 1 }
	},
	{
		id: "CLAY_MORTAR_SIGHT",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Clay Mortar Sight",
		nameTh: "ศูนย์เล็งดินเผา",
		effects: { artilleryBonusDmg: 1 }
	},
	{
		id: "DRIFTWOOD_IDOL",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Driftwood Idol",
		nameTh: "เทวรูปไม้ลอยทะเล",
		effects: { structureShieldCount: 1 }
	},
	{
		id: "TIN_WHISTLE",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Signalman Whistle",
		nameTh: "นกหวีดนายสถานี",
		effects: { turn1MoveBonus: 1 }
	},
	{
		id: "SHALE_SHARD",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Shale Impact Shard",
		nameTh: "สะเก็ดหินชนวน",
		effects: { bumpBonusDmg: 1 }
	},
	{
		id: "SALVAGE_LEDGER",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Salvage Ledger",
		nameTh: "สมุดบันทึกรวมซาก",
		effects: { bonusShardsOnWin: 15 }
	},
	{
		id: "RUSTED_GEAR",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Locomotive Pinion",
		nameTh: "เฟืองหัวรถจักรเก่า",
		effects: { killGrantsBonusMove: true }
	},
	{
		id: "BARNACLE_PLATE",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Barnacle Hull Plate",
		nameTh: "แผ่นเกราะเพรียงทะเล",
		effects: { startUnitShieldCount: 1, shieldReflectDmg: 1 }
	},
	{
		id: "TERRACOTTA_BELL",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Terracotta Ward Bell",
		nameTh: "กระดิ่งดินเผาคุ้มภัย",
		effects: { structureShieldCount: 1, friendlyFireBonusDmg: 1 }
	},
	{
		id: "COAL_CLINKER",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Furnace Clinker",
		nameTh: "ก้อนถ่านหินร้อน",
		effects: { pushLeavesHazard: "FIRE" }
	},
	{
		id: "FOGHORN_REED",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Foghorn Brass Reed",
		nameTh: "ลิ้นแตรหมอกทองเหลือง",
		effects: { friendlyFireBonusDmg: 1 }
	},
	{
		id: "GLAZED_SHARD",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Glazed Ceramic Shard",
		nameTh: "เศษเคลือบเซรามิก",
		effects: { overkillSplashDmg: 1 }
	},
	{
		id: "OIL_CAN_RELIC",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Oiler Brass Can",
		nameTh: "กาหยอดน้ำมันทองเหลือง",
		effects: { swapAppliesAcid: true }
	},
	{
		id: "TIDAL_COIN",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Sunken Mint Coin",
		nameTh: "เหรียญกษาปณ์จมสมุทร",
		effects: { bonusShardsOnWin: 20 }
	},
	{
		id: "MONSOON_BEAD",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Monsoon Prayer Bead",
		nameTh: "ลูกประคำมรสุม",
		effects: { envKillHealIntegrity: 1 }
	},
	{
		id: "COUPLER_LINK",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Boxcar Coupler Link",
		nameTh: "ข้อต่อโบกี้เหล็ก",
		effects: { bumpChainsDomino: true }
	},
	{
		id: "BUOY_LENS",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Buoy Fresnel Lens",
		nameTh: "เลนส์ทุ่นสัญญาณ",
		effects: { statusSpreadOnDeath: true }
	},
	{
		id: "BRICK_STAMP",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Master Brick Stamp",
		nameTh: "ตราประทับช่างอิฐ",
		effects: { shieldReflectDmg: 2 }
	},
	{
		id: "TRACK_CHOCK",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Steel Track Chock",
		nameTh: "ลิ่มหยุดล้อเหล็ก",
		effects: { startUnitShieldCount: 1 }
	},
	{
		id: "ANCHOR_PIN",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Mini Anchor Pin",
		nameTh: "เข็มกลัดสมอเรือ",
		effects: { meleeBonusDmg: 1 }
	},
	{
		id: "SLUICE_KEY",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Sluice Gate Key",
		nameTh: "กุญแจประตูน้ำโบราณ",
		effects: { pushLeavesHazard: "ACID" }
	},
	{
		id: "STEAM_VALVE_CAP",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Brass Valve Cap",
		nameTh: "ฝาวาล์วไอน้ำ",
		effects: { lineBonusDmg: 1 }
	},
	{
		id: "CORAL_COMPASS_NEEDLE",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Coral Needle",
		nameTh: "เข็มทิศปะการัง",
		effects: { swapAppliesAcid: true, artilleryBonusDmg: 1 }
	},
	{
		id: "EMBER_FLINT",
		rarity: "COMMON",
		themeId: "kiln_flood",
		nameEn: "Kiln Strike Flint",
		nameTh: "หินเหล็กไฟเตาเผา",
		effects: { enemySpawnDmg: 1 }
	},
	{
		id: "TELEGRAPH_TAPE",
		rarity: "COMMON",
		themeId: "railbreaker",
		nameEn: "Cipher Telegraph Tape",
		nameTh: "แถบโทรเลขรหัสลับ",
		effects: {
			bonusShardsOnWin: 15,
			turn1MoveBonus: 1
		}
	},
	{
		id: "SEA_GLASS_TOKEN",
		rarity: "COMMON",
		themeId: "salt_signal",
		nameEn: "Cobalt Sea Glass",
		nameTh: "แก้วทะเลสีคราม",
		effects: { killHealSelf: 1 }
	},
	{
		id: "ABYSSAL_COMPASS",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Abyssal Compass",
		nameTh: "เข็มทิศก้นสมุทร",
		legacyNameKey: "REM_COMPASS_NAME",
		legacyDescKey: "REM_COMPASS_DESC",
		legacyShortKey: "REM_COMPASS_SHORT",
		customBuyCores: 3,
		customSellCores: 2,
		customSellShards: 20,
		effects: { pushBonus: 1 }
	},
	{
		id: "KINTSUGI_HEART",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "Kintsugi Heart",
		nameTh: "หัวใจคินสึงิ",
		legacyNameKey: "REM_KINTSUGI_NAME",
		legacyDescKey: "REM_KINTSUGI_DESC",
		legacyShortKey: "REM_KINTSUGI_SHORT",
		customBuyCores: 3,
		customSellCores: 2,
		customSellShards: 20,
		effects: { bumpBonusDmg: 1 }
	},
	{
		id: "SUNKEN_BATTERY",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Sunken Battery",
		nameTh: "แบตเตอรี่จมน้ำ",
		legacyNameKey: "REM_BATTERY_NAME",
		legacyDescKey: "REM_BATTERY_DESC",
		legacyShortKey: "REM_BATTERY_SHORT",
		customBuyCores: 3,
		customSellCores: 2,
		customSellShards: 20,
		effects: { structureShieldCount: 2 }
	},
	{
		id: "MONSOON_CENSER",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "Monsoon Censer",
		nameTh: "กระถางธูปมรสุม",
		legacyNameKey: "REM_CENSER_NAME",
		legacyDescKey: "REM_CENSER_DESC",
		legacyShortKey: "REM_CENSER_SHORT",
		customBuyCores: 3,
		customSellCores: 2,
		customSellShards: 20,
		effects: { envKillHealIntegrity: 1 }
	},
	{
		id: "IRON_FLYWHEEL",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Iron Flywheel",
		nameTh: "ล้อช่วยแรงเหล็ก",
		legacyNameKey: "REM_FLYWHEEL_NAME",
		legacyDescKey: "REM_FLYWHEEL_DESC",
		legacyShortKey: "REM_FLYWHEEL_SHORT",
		customBuyCores: 3,
		customSellCores: 2,
		customSellShards: 20,
		effects: { maxHpBonus: 1 }
	},
	{
		id: "VOLTAIC_COIL",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Voltaic Coil",
		nameTh: "ขดลวดโวลตาอิก",
		legacyNameKey: "REM_COIL_NAME",
		legacyDescKey: "REM_COIL_DESC",
		legacyShortKey: "REM_COIL_SHORT",
		customBuyCores: 3,
		customSellCores: 2,
		customSellShards: 20,
		effects: { statusTargetBonusDmg: 1 }
	},
	{
		id: "HARPOON_WINCH",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Hydraulic Harpoon Winch",
		nameTh: "รอกฉมวกไฮดรอลิก",
		effects: { flatWeaponDmg: 1 }
	},
	{
		id: "FLOODGATE_TURBINE",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "Floodgate Turbine",
		nameTh: "กังหันประตูน้ำ",
		effects: { moveRangeBonus: 1 }
	},
	{
		id: "DYNAMO_CAPACITOR",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Dynamo Capacitor",
		nameTh: "ตัวเก็บประจุไดนาโม",
		effects: { startUnitShieldCount: 2 }
	},
	{
		id: "BRINE_EXTRACTOR",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Brine Salvage Extractor",
		nameTh: "เครื่องสกัดเกลือสินแร่",
		effects: { bonusCoresOnWin: 1 }
	},
	{
		id: "KILN_BELLOWS",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "Obsidian Kiln Bellows",
		nameTh: "สูบลมเตาออบซิเดียน",
		effects: {
			meleeBonusDmg: 1,
			bumpBonusDmg: 1
		}
	},
	{
		id: "RAIL_CAPACITOR",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Third-Rail Capacitor",
		nameTh: "ตัวเหนี่ยวนำรางไฟฟ้า",
		effects: {
			lineBonusDmg: 1,
			statusTargetBonusDmg: 1
		}
	},
	{
		id: "STORM_ASTROLABE",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Storm Astrolabe",
		nameTh: "แอสโตรเลบพายุคลั่ง",
		effects: { artilleryBonusDmg: 2 }
	},
	{
		id: "AMBER_PLATING",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "Fossil Amber Plating",
		nameTh: "แผ่นเกราะอำพันดึกดำบรรพ์",
		effects: { maxHpBonus: 2 }
	},
	{
		id: "PNEUMATIC_PISTON",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Pneumatic Ram Piston",
		nameTh: "ลูกสูบลมอัดกระแทก",
		effects: { pushBonus: 1, bumpChainsDomino: true }
	},
	{
		id: "SIREN_CONCH",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Resonant Siren Conch",
		nameTh: "สังข์ไซเรนก้องสมุทร",
		effects: { auraAdjacentEnemyDmg: 1, friendlyFireBonusDmg: 2 }
	},
	{
		id: "SLAG_IGNITER",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "Molten Slag Igniter",
		nameTh: "หัวจุดตะกรันหลอมเหลว",
		effects: { weaponApplyFire: true, statusSpreadOnDeath: true }
	},
	{
		id: "PRESSURE_GAUGE",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Overpressure Gauge",
		nameTh: "มาตรวัดแรงดันวิกฤต",
		effects: {
			enemySpawnDmg: 1,
			overkillSplashDmg: 2
		}
	},
	{
		id: "LIGHTHOUSE_PRISM",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Lighthouse Core Prism",
		nameTh: "ปริซึมแกนประภาคาร",
		effects: {
			maxIntegrityBonus: 1,
			structureShieldCount: 1
		}
	},
	{
		id: "MUD_GOLEM_SEAL",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "River Clay Seal",
		nameTh: "ตราประทับโกเลมดินโคลน",
		effects: {
			repairGrantsShield: true,
			shieldReflectDmg: 2
		}
	},
	{
		id: "BLOOD_OIL_PUMP",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Siphon Hydraulic Pump",
		nameTh: "ปั๊มดูดพลังงานสนามรบ",
		effects: {
			killHealSelf: 1,
			killGrantsBonusMove: true
		}
	},
	{
		id: "SEAWALL_ANCHOR",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Breakwater Iron Anchor",
		nameTh: "สมอเหล็กเขื่อนกันคลื่น",
		effects: { maxIntegrityBonus: 1, swapAppliesAcid: true }
	},
	{
		id: "MONSOON_DRUM",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "Bronze Monsoon Drum",
		nameTh: "กลองสำริดเรียกมรสุม",
		effects: { turn1MoveBonus: 2 }
	},
	{
		id: "SHUNT_SWITCH",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Yard Shunt Switch",
		nameTh: "สับรางฉุกเฉิน",
		effects: { moveRangeBonus: 1, pushLeavesHazard: "MINE" }
	},
	{
		id: "DEEP_SONAR_PING",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Abyssal Sonar Ping",
		nameTh: "โซนาร์ห้วงลึก",
		effects: { flatWeaponDmg: 1, friendlyFireBonusDmg: 2 }
	},
	{
		id: "CRUCIBLE_TONGS",
		rarity: "RARE",
		themeId: "kiln_flood",
		nameEn: "Crucible Master Tongs",
		nameTh: "คีมเบ้าหลอมปรมาจารย์",
		effects: { meleeBonusDmg: 2, overkillSplashDmg: 1 }
	},
	{
		id: "CINDER_BOILER",
		rarity: "RARE",
		themeId: "railbreaker",
		nameEn: "Cinder Micro-Boiler",
		nameTh: "หม้อไอน้ำจิ๋วเถ้าถ่าน",
		effects: { turnStartRegen: 1 }
	},
	{
		id: "SALVAGE_MAGNET",
		rarity: "RARE",
		themeId: "salt_signal",
		nameEn: "Neodymium Salvage Magnet",
		nameTh: "แม่เหล็กกู้ภัยพลังสูง",
		effects: {
			bonusShardsOnWin: 35,
			bonusCoresOnWin: 1
		}
	},
	{
		id: "LEVIATHAN_RIB",
		rarity: "EPIC",
		themeId: "salt_signal",
		nameEn: "Leviathan Calcified Rib",
		nameTh: "ซี่โครงเลเวียธานกลายเป็นหิน",
		effects: {
			maxHpBonus: 2,
			flatWeaponDmg: 1
		}
	},
	{
		id: "KINTSUGI_CROWN",
		rarity: "EPIC",
		themeId: "kiln_flood",
		nameEn: "Kintsugi Gold Crown",
		nameTh: "มงกุฎทองคินสึงิ",
		effects: {
			bumpBonusDmg: 2,
			pushBonus: 1,
			bumpChainsDomino: true
		}
	},
	{
		id: "DREADNOUGHT_PLATE",
		rarity: "EPIC",
		themeId: "railbreaker",
		nameEn: "Dreadnought Armor Plate",
		nameTh: "แผ่นเกราะเรือประจัญบาน",
		effects: {
			grantArmor: true,
			maxHpBonus: 1,
			shieldReflectDmg: 2
		}
	},
	{
		id: "CORROSIVE_INJECTOR",
		rarity: "EPIC",
		themeId: "salt_signal",
		nameEn: "Abyssal Acid Injector",
		nameTh: "หัวฉีดกรดก้นสมุทร",
		effects: {
			weaponApplyAcid: true,
			statusSpreadOnDeath: true,
			flatWeaponDmg: 1
		}
	},
	{
		id: "SOLAR_KILN_CORE",
		rarity: "EPIC",
		themeId: "kiln_flood",
		nameEn: "Solar Kiln Core",
		nameTh: "แกนเตาเผาสุริยะ",
		effects: {
			weaponApplyFire: true,
			statusTargetBonusDmg: 2,
			pushLeavesHazard: "FIRE"
		}
	},
	{
		id: "TESLA_COIL_ARRAY",
		rarity: "EPIC",
		themeId: "railbreaker",
		nameEn: "Tesla Arc Array",
		nameTh: "เสาอาร์กเทสลา",
		effects: {
			enemySpawnDmg: 2,
			lineBonusDmg: 1
		}
	},
	{
		id: "AEGIS_BEACON_CELL",
		rarity: "EPIC",
		themeId: "salt_signal",
		nameEn: "Aegis Beacon Cell",
		nameTh: "เซลล์โล่ประภาคารเอจิส",
		effects: {
			startUnitShieldCount: 3,
			structureShieldCount: 2,
			shieldReflectDmg: 2
		}
	},
	{
		id: "STORM_CHARIOT_AXLE",
		rarity: "EPIC",
		themeId: "railbreaker",
		nameEn: "Storm Chariot Axle",
		nameTh: "เพลารถศึกพายุ",
		effects: {
			moveRangeBonus: 1,
			flatWeaponDmg: 1,
			killGrantsBonusMove: true
		}
	},
	{
		id: "VAMPIRIC_TURBINE",
		rarity: "EPIC",
		themeId: "kiln_flood",
		nameEn: "Reaper Siphon Turbine",
		nameTh: "กังหันดูดวิญญาณ",
		effects: {
			killHealSelf: 2,
			killGrantShield: true
		}
	},
	{
		id: "SEISMIC_HAMMER",
		rarity: "EPIC",
		themeId: "railbreaker",
		nameEn: "Seismic Pile Driver",
		nameTh: "ค้อนตอกแผ่นดินไหว",
		effects: {
			meleeBonusDmg: 2,
			bumpBonusDmg: 1,
			overkillSplashDmg: 2
		}
	},
	{
		id: "ABYSSAL_BARRAGE_LENS",
		rarity: "EPIC",
		themeId: "salt_signal",
		nameEn: "Abyssal Barrage Lens",
		nameTh: "เลนส์ระดมยิงห้วงลึก",
		effects: {
			artilleryBonusDmg: 2,
			pushBonus: 1,
			friendlyFireBonusDmg: 2
		}
	},
	{
		id: "PHOENIX_GLAZE",
		rarity: "EPIC",
		themeId: "kiln_flood",
		nameEn: "Phoenix Kiln Glaze",
		nameTh: "เคลือบฟีนิกซ์อมตะ",
		effects: {
			turnStartRegen: 1,
			maxHpBonus: 2
		}
	},
	{
		id: "RAIL_OVERCLOCK_BUS",
		rarity: "EPIC",
		themeId: "railbreaker",
		nameEn: "Overclock Relay Bus",
		nameTh: "บัสรีเลย์โอเวอร์คล็อก",
		effects: { bonusCoresOnWin: 2 }
	},
	{
		id: "MAELSTROM_GYRO",
		rarity: "EPIC",
		themeId: "salt_signal",
		nameEn: "Maelstrom Gyroscope",
		nameTh: "ไจโรสโคปน้ำวนยักษ์",
		effects: {
			pushBonus: 1,
			auraAdjacentEnemyDmg: 1,
			swapAppliesAcid: true
		}
	},
	{
		id: "FORTRESS_KEYSTONE",
		rarity: "EPIC",
		themeId: "kiln_flood",
		nameEn: "Citadel Keystone",
		nameTh: "ศิลาหลักป้อมปราการ",
		effects: {
			maxIntegrityBonus: 2,
			structureShieldCount: 2
		}
	},
	{
		id: "PLASMA_RIVETER",
		rarity: "EPIC",
		themeId: "railbreaker",
		nameEn: "Plasma Riveter Core",
		nameTh: "แกนยิงหมุดพลาสมา",
		effects: {
			flatWeaponDmg: 1,
			statusTargetBonusDmg: 1,
			overkillSplashDmg: 2
		}
	},
	{
		id: "TIDEBREAKER_BELL",
		rarity: "EPIC",
		themeId: "salt_signal",
		nameEn: "Tidebreaker Bronze Bell",
		nameTh: "ระฆังสยบคลื่นยักษ์",
		effects: {
			envKillHealIntegrity: 2,
			pushBonus: 1
		}
	},
	{
		id: "CHRONO_PENDULUM",
		rarity: "EPIC",
		themeId: "railbreaker",
		nameEn: "Chrono Brass Pendulum",
		nameTh: "ลูกตุ้มนาฬิกากาลเวลา",
		effects: {
			moveRangeBonus: 1,
			turn1MoveBonus: 2,
			killGrantsBonusMove: true
		}
	},
	{
		id: "MAGMA_MANTLE",
		rarity: "EPIC",
		themeId: "kiln_flood",
		nameEn: "Magma Furnace Mantle",
		nameTh: "ผ้าคลุมแมกมาเตาหลอม",
		effects: { auraAdjacentEnemyDmg: 2, pushLeavesHazard: "FIRE" }
	},
	{
		id: "GUARDIAN_MATRICE",
		rarity: "EPIC",
		themeId: "salt_signal",
		nameEn: "Guardian Shield Matrix",
		nameTh: "เมทริกซ์โล่ผู้พิทักษ์",
		effects: {
			repairGrantsShield: true,
			startUnitShieldCount: 3,
			shieldReflectDmg: 3
		}
	},
	{
		id: "SIEGE_MORTAR_CORE",
		rarity: "EPIC",
		themeId: "kiln_flood",
		nameEn: "Siege Mortar Core",
		nameTh: "แกนปืนใหญ่ทำลายล้าง",
		effects: { artilleryBonusDmg: 3, pushLeavesHazard: "MINE" }
	},
	{
		id: "GOLDEN_MANIFEST",
		rarity: "EPIC",
		themeId: "railbreaker",
		nameEn: "Imperial Freight Manifest",
		nameTh: "บัญชีขนส่งทองคำหลวง",
		effects: {
			bonusCoresOnWin: 1,
			bonusShardsOnWin: 60
		}
	},
	{
		id: "POSEIDON_TRIDENT_SHARD",
		rarity: "LEGEND",
		themeId: "salt_signal",
		nameEn: "Abyssal Sovereign Trident",
		nameTh: "ตรีศูลราชันย์ห้วงสมุทร",
		effects: {
			flatWeaponDmg: 2,
			pushBonus: 1
		}
	},
	{
		id: "HEPHAESTUS_ANVIL",
		rarity: "LEGEND",
		themeId: "kiln_flood",
		nameEn: "Eternal Kiln Anvil",
		nameTh: "ทั่งหลอมนิรันดร์",
		effects: {
			bumpBonusDmg: 3,
			grantArmor: true
		}
	},
	{
		id: "IRON_EMPEROR_ENGINE",
		rarity: "LEGEND",
		themeId: "railbreaker",
		nameEn: "Iron Emperor Engine",
		nameTh: "เครื่องจักรจักรพรรดิเหล็ก",
		effects: {
			maxHpBonus: 3,
			flatWeaponDmg: 2
		}
	},
	{
		id: "SKYWARD_TURBINE",
		rarity: "LEGEND",
		themeId: "salt_signal",
		nameEn: "Zephyr Wing Turbine",
		nameTh: "กังหันปีกวายุ",
		effects: {
			grantFlying: true,
			moveRangeBonus: 1
		}
	},
	{
		id: "CATACLYSM_REACTOR",
		rarity: "LEGEND",
		themeId: "railbreaker",
		nameEn: "Cataclysm Zero Reactor",
		nameTh: "เตาปฏิกรณ์มหาวิบัติ",
		effects: {
			flatWeaponDmg: 2,
			enemySpawnDmg: 2
		}
	},
	{
		id: "IMMORTAL_BULWARK",
		rarity: "LEGEND",
		themeId: "kiln_flood",
		nameEn: "Immortal Seawall Bulwark",
		nameTh: "ปราการกันคลื่นอมตะ",
		effects: {
			maxIntegrityBonus: 3,
			structureShieldCount: 4
		}
	},
	{
		id: "CRIMSON_VORTEX_HEART",
		rarity: "LEGEND",
		themeId: "kiln_flood",
		nameEn: "Crimson Vortex Heart",
		nameTh: "หัวใจวังวนโลหิต",
		effects: {
			killHealSelf: 2,
			killGrantShield: true,
			flatWeaponDmg: 1
		}
	},
	{
		id: "VENOM_TYPHOON_URN",
		rarity: "LEGEND",
		themeId: "salt_signal",
		nameEn: "Venom Typhoon Urn",
		nameTh: "โกศพายุพิษกรด",
		effects: {
			weaponApplyAcid: true,
			statusTargetBonusDmg: 2
		}
	},
	{
		id: "SOLAR_FLARE_CHALICE",
		rarity: "LEGEND",
		themeId: "kiln_flood",
		nameEn: "Solar Flare Chalice",
		nameTh: "จอกเปลวสุริยะ",
		effects: {
			weaponApplyFire: true,
			auraAdjacentEnemyDmg: 2,
			flatWeaponDmg: 1
		}
	},
	{
		id: "LIGHTNING_RAIL_SPINE",
		rarity: "LEGEND",
		themeId: "railbreaker",
		nameEn: "Thunder-Rail Spine",
		nameTh: "แกนสันหลังรางอัสนี",
		effects: {
			lineBonusDmg: 3,
			moveRangeBonus: 1
		}
	},
	{
		id: "KRAKEN_TIDE_CROWN",
		rarity: "LEGEND",
		themeId: "salt_signal",
		nameEn: "Kraken Tide Crown",
		nameTh: "มงกุฎคราเคนคลื่นคลั่ง",
		effects: {
			pushBonus: 2,
			envKillHealIntegrity: 2
		}
	},
	{
		id: "CHRONO_CLOCKWORK_EYE",
		rarity: "LEGEND",
		themeId: "railbreaker",
		nameEn: "Clockwork Oracle Eye",
		nameTh: "เนตรกลไกพยากรณ์เวลา",
		effects: {
			moveRangeBonus: 2,
			startUnitShieldCount: 3
		}
	},
	{
		id: "SOVEREIGN_TREASURY",
		rarity: "LEGEND",
		themeId: "salt_signal",
		nameEn: "Sunken Sovereign Vault",
		nameTh: "คลังสมบัติจักรพรรดิจมสมุทร",
		effects: {
			bonusCoresOnWin: 3,
			bonusShardsOnWin: 80
		}
	},
	{
		id: "TITAN_HYDRAULIC_FIST",
		rarity: "LEGEND",
		themeId: "railbreaker",
		nameEn: "Titan Hydraulic Fist",
		nameTh: "หมัดไฮดรอลิกไททัน",
		effects: {
			meleeBonusDmg: 3,
			bumpBonusDmg: 2
		}
	},
	{
		id: "OBLIVION_MORTAR_BELL",
		rarity: "LEGEND",
		themeId: "kiln_flood",
		nameEn: "Oblivion Siege Bell",
		nameTh: "ระฆังปืนใหญ่สูญสลาย",
		effects: {
			artilleryBonusDmg: 3,
			flatWeaponDmg: 1
		}
	},
	{
		id: "ETERNAL_SPRING_CORE",
		rarity: "LEGEND",
		themeId: "salt_signal",
		nameEn: "Eternal Tide-Spring Core",
		nameTh: "แก่นน้ำพุอมตะ",
		effects: {
			turnStartRegen: 2,
			maxHpBonus: 2,
			startUnitShieldCount: 3
		}
	},
	{
		id: "ASTRAL_LEVIATHAN_SOUL",
		rarity: "COSMIC_GOD",
		themeId: "salt_signal",
		nameEn: "Astral Leviathan Soul",
		nameTh: "ดวงจิตเลเวียธานแห่งดาราจักร",
		effects: {
			flatWeaponDmg: 3,
			pushBonus: 2,
			maxHpBonus: 4,
			grantFlying: true
		}
	},
	{
		id: "SINGULARITY_KILN",
		rarity: "COSMIC_GOD",
		themeId: "kiln_flood",
		nameEn: "Singularity Kiln of Creation",
		nameTh: "เตาหลอมเอกภพแห่งการสร้างสรรค์",
		effects: {
			flatWeaponDmg: 3,
			bumpBonusDmg: 3,
			weaponApplyFire: true,
			auraAdjacentEnemyDmg: 3,
			overkillSplashDmg: 3
		}
	},
	{
		id: "OMNI_RAIL_THRONE",
		rarity: "COSMIC_GOD",
		themeId: "railbreaker",
		nameEn: "Throne of the Endless Rail",
		nameTh: "บัลลังก์รางเหล็กนิรันดร์กาล",
		effects: {
			flatWeaponDmg: 3,
			grantArmor: true,
			startUnitShieldCount: 3,
			turnStartRegen: 2,
			maxHpBonus: 3,
			bumpChainsDomino: true
		}
	},
	{
		id: "CELESTIAL_AEGIS_HALO",
		rarity: "COSMIC_GOD",
		themeId: "salt_signal",
		nameEn: "Celestial Aegis Halo",
		nameTh: "วงแหวนศักดิ์สิทธิ์เอจิสสวรรค์",
		effects: {
			maxIntegrityBonus: 4,
			structureShieldCount: 4,
			startUnitShieldCount: 3,
			killGrantShield: true,
			shieldReflectDmg: 4
		}
	},
	{
		id: "VOID_STAR_DISINTEGRATOR",
		rarity: "COSMIC_GOD",
		themeId: "railbreaker",
		nameEn: "Void-Star Disintegrator",
		nameTh: "ปืนใหญ่ดาราสูญญากาศ",
		effects: {
			flatWeaponDmg: 4,
			weaponApplyAcid: true,
			statusTargetBonusDmg: 3,
			statusSpreadOnDeath: true
		}
	},
	{
		id: "CHRONO_GOD_HOURGLASS",
		rarity: "COSMIC_GOD",
		themeId: "salt_signal",
		nameEn: "Hourglass of the First Tide",
		nameTh: "นาฬิกาทรายแห่งปฐมกาล",
		effects: {
			moveRangeBonus: 2,
			turn1MoveBonus: 2,
			flatWeaponDmg: 2,
			bonusCoresOnWin: 3,
			killGrantsBonusMove: true
		}
	},
	{
		id: "SUPERNOVA_CRUCIBLE",
		rarity: "COSMIC_GOD",
		themeId: "kiln_flood",
		nameEn: "Supernova Genesis Crucible",
		nameTh: "เบ้าหลอมซูเปอร์โนวา",
		effects: {
			enemySpawnDmg: 4,
			auraAdjacentEnemyDmg: 3,
			flatWeaponDmg: 2,
			overkillSplashDmg: 3
		}
	},
	{
		id: "PRIMORDIAL_GRAVITY_CROWN",
		rarity: "COSMIC_GOD",
		themeId: "railbreaker",
		nameEn: "Primordial Gravity Crown",
		nameTh: "มงกุฎแรงโน้มถ่วงปฐมเทพ",
		effects: {
			pushBonus: 3,
			bumpBonusDmg: 4,
			envKillHealIntegrity: 3,
			bumpChainsDomino: true,
			friendlyFireBonusDmg: 3
		}
	},
	{
		id: "NEBULA_HEART_ENGINE",
		rarity: "COSMIC_GOD",
		themeId: "kiln_flood",
		nameEn: "Nebula Heart Overdrive",
		nameTh: "หัวใจเนบิวลาโอเวอร์ไดรฟ์",
		effects: {
			maxHpBonus: 5,
			turnStartRegen: 3,
			killHealSelf: 3,
			killGrantShield: true
		}
	},
	{
		id: "APOTHEOSIS_SIGNAL_CODEX",
		rarity: "COSMIC_GOD",
		themeId: "salt_signal",
		nameEn: "Apotheosis Signal Codex",
		nameTh: "คัมภีร์สัญญาณจุติเทพเจ้า",
		effects: {
			flatWeaponDmg: 3,
			maxHpBonus: 3,
			moveRangeBonus: 1,
			pushBonus: 1,
			bonusCoresOnWin: 4,
			bonusShardsOnWin: 120,
			pushLeavesHazard: "MINE"
		}
	}
];
export const ANCIENT_REMNANTS: Record<AncientRemnantId, AncientRemnantDef> = {};
export const ALL_ANCIENT_REMNANT_IDS: AncientRemnantId[] = [];
for (const seed of RAW_REMNANTS) {
	const meta = RARITY_META[seed.rarity];
	const generated = buildEffectTexts(seed.effects);
	const def: AncientRemnantDef = {
		id: seed.id,
		rarity: seed.rarity,
		themeId: seed.themeId,
		nameKey: seed.legacyNameKey ?? `REM_${seed.id}_NAME`,
		descKey: seed.legacyDescKey ?? `REM_${seed.id}_DESC`,
		buffShortKey: seed.legacyShortKey ?? `REM_${seed.id}_SHORT`,
		nameEn: seed.nameEn,
		nameTh: seed.nameTh,
		descEn: generated.descEn,
		descTh: generated.descTh,
		shortEn: generated.shortEn,
		shortTh: generated.shortTh,
		buyCostCores: seed.customBuyCores ?? meta.buyCostCores,
		sellCores: seed.customSellCores ?? meta.sellCores,
		sellShards: seed.customSellShards ?? meta.sellShards,
		effects: seed.effects
	};
	ANCIENT_REMNANTS[seed.id] = def;
	ALL_ANCIENT_REMNANT_IDS.push(seed.id);
}
export const REMNANT_IDS_BY_RARITY: Record<RemnantRarity, AncientRemnantId[]> = {
	COMMON: ALL_ANCIENT_REMNANT_IDS.filter((id) => ANCIENT_REMNANTS[id].rarity === "COMMON"),
	RARE: ALL_ANCIENT_REMNANT_IDS.filter((id) => ANCIENT_REMNANTS[id].rarity === "RARE"),
	EPIC: ALL_ANCIENT_REMNANT_IDS.filter((id) => ANCIENT_REMNANTS[id].rarity === "EPIC"),
	LEGEND: ALL_ANCIENT_REMNANT_IDS.filter((id) => ANCIENT_REMNANTS[id].rarity === "LEGEND"),
	COSMIC_GOD: ALL_ANCIENT_REMNANT_IDS.filter((id) => ANCIENT_REMNANTS[id].rarity === "COSMIC_GOD")
};
export function getRemnantName(id: AncientRemnantId, locale: Locale): string {
	const def = ANCIENT_REMNANTS[id];
	if (!def) return id;
	return locale === "th" ? def.nameTh : def.nameEn;
}
export function getRemnantDesc(id: AncientRemnantId, locale: Locale): string {
	const def = ANCIENT_REMNANTS[id];
	if (!def) return "";
	return locale === "th" ? def.descTh : def.descEn;
}
export function getRemnantShort(id: AncientRemnantId, locale: Locale): string {
	const def = ANCIENT_REMNANTS[id];
	if (!def) return "";
	return locale === "th" ? def.shortTh : def.shortEn;
}
export function getRarityLabel(rarity: RemnantRarity, locale: Locale): string {
	return locale === "th" ? RARITY_META[rarity].labelTh : RARITY_META[rarity].labelEn;
}
/**
* Pure deterministic aggregator for unlimited equipped Ancient Remnants.
* Supports arbitrary counts (0, 10, 108, or stacked duplicates) with zero slot cap.
*/
export function aggregateRemnantEffects(remnantIds: AncientRemnantId[]): AggregatedRemnantEffects {
	const agg: AggregatedRemnantEffects = {
		flatWeaponDmg: 0,
		meleeBonusDmg: 0,
		lineBonusDmg: 0,
		artilleryBonusDmg: 0,
		statusTargetBonusDmg: 0,
		bumpBonusDmg: 0,
		pushBonus: 0,
		maxHpBonus: 0,
		moveRangeBonus: 0,
		turn1MoveBonus: 0,
		structureShieldCount: 0,
		startUnitShieldCount: 0,
		grantArmor: false,
		grantFlying: false,
		repairGrantsShield: false,
		repairHealBonus: 0,
		envKillHealIntegrity: 0,
		killHealSelf: 0,
		killGrantShield: false,
		turnStartRegen: 0,
		weaponApplyFire: false,
		weaponApplyAcid: false,
		bonusCoresOnWin: 0,
		bonusShardsOnWin: 0,
		maxIntegrityBonus: 0,
		enemySpawnDmg: 0,
		auraAdjacentEnemyDmg: 0,
		overkillSplashDmg: 0,
		pushLeavesHazard: "NONE",
		bumpChainsDomino: false,
		killGrantsBonusMove: false,
		statusSpreadOnDeath: false,
		friendlyFireBonusDmg: 0,
		swapAppliesAcid: false,
		shieldReflectDmg: 0
	};
	const hazardRank: Record<'NONE' | 'FIRE' | 'ACID' | 'MINE', number> = { NONE: 0, FIRE: 1, ACID: 2, MINE: 3 };
	for (const id of remnantIds) {
		const def = ANCIENT_REMNANTS[id];
		if (!def) continue;
		const e = def.effects;
		if (e.flatWeaponDmg) agg.flatWeaponDmg += e.flatWeaponDmg;
		if (e.meleeBonusDmg) agg.meleeBonusDmg += e.meleeBonusDmg;
		if (e.lineBonusDmg) agg.lineBonusDmg += e.lineBonusDmg;
		if (e.artilleryBonusDmg) agg.artilleryBonusDmg += e.artilleryBonusDmg;
		if (e.statusTargetBonusDmg) agg.statusTargetBonusDmg += e.statusTargetBonusDmg;
		if (e.bumpBonusDmg) agg.bumpBonusDmg += e.bumpBonusDmg;
		if (e.pushBonus) agg.pushBonus += e.pushBonus;
		if (e.maxHpBonus) agg.maxHpBonus += e.maxHpBonus;
		if (e.moveRangeBonus) agg.moveRangeBonus += e.moveRangeBonus;
		if (e.turn1MoveBonus) agg.turn1MoveBonus += e.turn1MoveBonus;
		if (e.structureShieldCount) agg.structureShieldCount += e.structureShieldCount;
		if (e.startUnitShieldCount) agg.startUnitShieldCount += e.startUnitShieldCount;
		if (e.grantArmor) agg.grantArmor = true;
		if (e.grantFlying) agg.grantFlying = true;
		if (e.repairGrantsShield) agg.repairGrantsShield = true;
		if (e.repairHealBonus) agg.repairHealBonus += e.repairHealBonus;
		if (e.envKillHealIntegrity) agg.envKillHealIntegrity += e.envKillHealIntegrity;
		if (e.killHealSelf) agg.killHealSelf += e.killHealSelf;
		if (e.killGrantShield) agg.killGrantShield = true;
		if (e.turnStartRegen) agg.turnStartRegen += e.turnStartRegen;
		if (e.weaponApplyFire) agg.weaponApplyFire = true;
		if (e.weaponApplyAcid) agg.weaponApplyAcid = true;
		if (e.bonusCoresOnWin) agg.bonusCoresOnWin += e.bonusCoresOnWin;
		if (e.bonusShardsOnWin) agg.bonusShardsOnWin += e.bonusShardsOnWin;
		if (e.maxIntegrityBonus) agg.maxIntegrityBonus += e.maxIntegrityBonus;
		if (e.enemySpawnDmg) agg.enemySpawnDmg += e.enemySpawnDmg;
		if (e.auraAdjacentEnemyDmg) agg.auraAdjacentEnemyDmg += e.auraAdjacentEnemyDmg;
		if (e.overkillSplashDmg) agg.overkillSplashDmg += e.overkillSplashDmg;
		if (e.pushLeavesHazard && hazardRank[e.pushLeavesHazard] > hazardRank[agg.pushLeavesHazard]) {
			agg.pushLeavesHazard = e.pushLeavesHazard;
		}
		if (e.bumpChainsDomino) agg.bumpChainsDomino = true;
		if (e.killGrantsBonusMove) agg.killGrantsBonusMove = true;
		if (e.statusSpreadOnDeath) agg.statusSpreadOnDeath = true;
		if (e.friendlyFireBonusDmg) agg.friendlyFireBonusDmg += e.friendlyFireBonusDmg;
		if (e.swapAppliesAcid) agg.swapAppliesAcid = true;
		if (e.shieldReflectDmg) agg.shieldReflectDmg += e.shieldReflectDmg;
	}
	return agg;
}
/**
* Rarity drop weights scale dynamically with Endless Wave (or Campaign Sector).
* Higher waves strongly increase Epic, Legend, and Cosmic-God appearance rates!
*/
export function getRarityWeightsForTier(tier: number, isBoss = false): Record<RemnantRarity, number> {
	const t = Math.max(1, tier);
	const common = Math.max(10, 48 - (t - 1) * 3 - (isBoss ? 18 : 0));
	const rare = Math.max(16, 30 - Math.max(0, t - 5) * 1.2 - (isBoss ? 6 : 0));
	const epic = Math.min(34, 14 + (t - 1) * 1.8 + (isBoss ? 10 : 0));
	const legend = Math.min(28, 6 + (t - 1) * 1.5 + (isBoss ? 10 : 0));
	const cosmic = Math.min(20, 2 + Math.max(0, t - 1) * 1.1 + (isBoss ? 6 : 0));
	return {
		COMMON: Math.round(common),
		RARE: Math.round(rare),
		EPIC: Math.round(epic),
		LEGEND: Math.round(legend),
		COSMIC_GOD: Math.round(cosmic)
	};
}
export function rollWeightedRemnants(rng: SeededRng, count: number, options: { owned?: AncientRemnantId[]; tier?: number; isBoss?: boolean; minRarity?: RemnantRarity; allowOwnedFallback?: boolean } = {}): AncientRemnantId[] {
	const ownedSet = new Set(options.owned ?? []);
	const tier = options.tier ?? 1;
	const isBoss = Boolean(options.isBoss);
	const minIdx = options.minRarity ? RARITY_ORDER.indexOf(options.minRarity) : 0;
	const allowFallback = options.allowOwnedFallback ?? true;
	const weights = getRarityWeightsForTier(tier, isBoss);
	const picked: AncientRemnantId[] = [];
	const pickedSet = new Set<AncientRemnantId>();
	for (let i = 0; i < count; i++) {
		const allowedRarities = RARITY_ORDER.filter((_, rIdx) => rIdx >= minIdx);
		const weightedRarities: { rarity: RemnantRarity; weight: number; pool: AncientRemnantId[] }[] = [];
		for (const r of allowedRarities) {
			const unownedPool = REMNANT_IDS_BY_RARITY[r].filter((id) => !ownedSet.has(id) && !pickedSet.has(id));
			const fallbackPool = allowFallback ? REMNANT_IDS_BY_RARITY[r].filter((id) => !pickedSet.has(id)) : [];
			const pool = unownedPool.length > 0 ? unownedPool : fallbackPool;
			if (pool.length > 0) weightedRarities.push({
				rarity: r,
				weight: Math.max(1, weights[r]),
				pool
			});
		}
		if (weightedRarities.length === 0) break;
		const totalWeight = weightedRarities.reduce((acc, item) => acc + item.weight, 0);
		let roll = rng.nextInt(totalWeight);
		let chosenEntry = weightedRarities[0];
		for (const entry of weightedRarities) {
			if (roll < entry.weight) {
				chosenEntry = entry;
				break;
			}
			roll -= entry.weight;
		}
		const chosenId = chosenEntry.pool[rng.nextInt(chosenEntry.pool.length)];
		picked.push(chosenId);
		pickedSet.add(chosenId);
	}
	return picked;
}
export function formatAggregatedSummary(agg: AggregatedRemnantEffects, locale: Locale): string[] {
	const th = locale === "th";
	const items: string[] = [];
	if (agg.flatWeaponDmg > 0) items.push(`+${agg.flatWeaponDmg} DMG`);
	if (agg.meleeBonusDmg > 0) items.push(`+${agg.meleeBonusDmg} ${th ? "ประชิด" : "Melee"}`);
	if (agg.lineBonusDmg > 0) items.push(`+${agg.lineBonusDmg} ${th ? "เส้นตรง" : "Line"}`);
	if (agg.artilleryBonusDmg > 0) items.push(`+${agg.artilleryBonusDmg} ${th ? "ปืนใหญ่" : "Artillery"}`);
	if (agg.statusTargetBonusDmg > 0) items.push(`+${agg.statusTargetBonusDmg} ${th ? "vs สถานะ" : "vs Status"}`);
	if (agg.bumpBonusDmg > 0) items.push(`+${agg.bumpBonusDmg} ${th ? "ชน" : "Bump"}`);
	if (agg.pushBonus > 0) items.push(`+${agg.pushBonus} ${th ? "ผลัก/ดึง" : "Push/Pull"}`);
	if (agg.maxHpBonus > 0) items.push(`+${agg.maxHpBonus} HP`);
	if (agg.moveRangeBonus > 0) items.push(`+${agg.moveRangeBonus} ${th ? "เดิน" : "Move"}`);
	if (agg.turn1MoveBonus > 0) items.push(`+${agg.turn1MoveBonus} ${th ? "เดิน(T1)" : "MV(T1)"}`);
	if (agg.startUnitShieldCount > 0) items.push(`${Math.min(3, agg.startUnitShieldCount)} ${th ? "โล่เริ่ม" : "Start Shd"}`);
	if (agg.structureShieldCount > 0) items.push(`+${agg.structureShieldCount} ${th ? "โล่หอ" : "Grid Shd"}`);
	if (agg.maxIntegrityBonus > 0) items.push(`+${agg.maxIntegrityBonus} ${th ? "หอสูงสุด" : "Max Grid"}`);
	if (agg.turnStartRegen > 0) items.push(`+${agg.turnStartRegen} ${th ? "ฟื้น/เทิร์น" : "Regen/T"}`);
	if (agg.killHealSelf > 0) items.push(`+${agg.killHealSelf} ${th ? "ดูดเลือด" : "Kill Heal"}`);
	if (agg.enemySpawnDmg > 0) items.push(`${agg.enemySpawnDmg} ${th ? "ดาเมจเกิด" : "Spawn DMG"}`);
	if (agg.auraAdjacentEnemyDmg > 0) items.push(`${agg.auraAdjacentEnemyDmg} ${th ? "ออร่า" : "Aura DMG"}`);
	if (agg.envKillHealIntegrity > 0) items.push(`${agg.envKillHealIntegrity}× ${th ? "ฆ่าสิ่งแวดล้อม+หอ" : "Env+Grid"}`);
	if (agg.grantArmor) items.push(th ? "เกราะทั้งทีม" : "Armor");
	if (agg.grantFlying) items.push(th ? "บินทั้งทีม" : "Flight");
	if (agg.weaponApplyFire) items.push(th ? "ตีติดไฟ" : "Fire Hits");
	if (agg.weaponApplyAcid) items.push(th ? "ตีติดกรด" : "Acid Hits");
	if (agg.killGrantShield) items.push(th ? "ฆ่า+โล่" : "Kill Shield");
	if (agg.repairGrantsShield) items.push(th ? "ซ่อม+โล่" : "Repair Shield");
	if (agg.bonusCoresOnWin > 0) items.push(`+${agg.bonusCoresOnWin} ${th ? "คอร์/ด่าน" : "Cores/Win"}`);
	if (agg.bonusShardsOnWin > 0) items.push(`+${agg.bonusShardsOnWin} Shards`);
	if (agg.overkillSplashDmg > 0) items.push(`★ ${th ? "สาดส่วนเกิน" : "Overkill"} +${agg.overkillSplashDmg}`);
	if (agg.pushLeavesHazard !== "NONE") items.push(`★ ${th ? "ผลักทิ้ง" : "Push→"}${agg.pushLeavesHazard}`);
	if (agg.bumpChainsDomino) items.push(`★ ${th ? "ผลักโดมิโน" : "Domino Push"}`);
	if (agg.killGrantsBonusMove) items.push(`★ ${th ? "ฆ่า→เดินต่อ" : "Kill Re-Move"}`);
	if (agg.statusSpreadOnDeath) items.push(`★ ${th ? "แพร่สถานะ" : "Contagion"}`);
	if (agg.friendlyFireBonusDmg > 0) items.push(`★ ${th ? "ยิงพวกเอง" : "FF"} +${agg.friendlyFireBonusDmg}`);
	if (agg.swapAppliesAcid) items.push(`★ ${th ? "สลับ→กรด" : "Swap Acid"}`);
	if (agg.shieldReflectDmg > 0) items.push(`★ ${th ? "สะท้อนโล่" : "Reflect"} ${agg.shieldReflectDmg}`);
	return items;
}
