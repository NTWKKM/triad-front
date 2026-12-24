import { BattleMutatorId, EnemyTrait, Locale, MapArchetype } from '../core/types';
import { SeededRng } from '../core/rng';

export interface BattleMutatorDef {
  id: BattleMutatorId;
  nameEn: string;
  nameTh: string;
  descEn: string;
  descTh: string;
  shortEn: string;
  shortTh: string;
  accentHex: string;
}

export const BATTLE_MUTATORS: Record<BattleMutatorId, BattleMutatorDef> = {
  IRON_ANCHORS: {
    id: 'IRON_ANCHORS',
    nameEn: 'Iron Anchors',
    nameTh: 'สมอเหล็กยึดราก',
    descEn: 'Alpha & Boss threats are Anchored (-1 incoming push/pull distance). Counter with +Push builds, Swap, or lethal damage.',
    descTh: 'ศัตรูระดับ Alpha และบอสติดสถานะยึดราก (ลดระยะถูกผลัก/ดึง -1 ช่อง) แก้ทางด้วยสายเพิ่มระยะผลัก, สลับตำแหน่ง หรือยิงปิด',
    shortEn: 'Elites: -1 Push',
    shortTh: 'ตัวเก่ง: ผลัก -1',
    accentHex: '#94a3b8',
  },
  REACTIVE_CARAPACE: {
    id: 'REACTIVE_CARAPACE',
    nameEn: 'Reactive Carapace',
    nameTh: 'เปลือกสะท้อนพลังงาน',
    descEn: 'Enemies gain an Energy Shield the first time they survive weapon damage. Counter with one-shots, bumps, or water/chasm kills.',
    descTh: 'ศัตรูที่รอดจากการโจมตีครั้งแรกจะสร้างโล่พลังงานทันที แก้ทางด้วยดาเมจทีเดียวตาย การชน หรือผลักตกน้ำ/เหว',
    shortEn: 'First Survive: +Shield',
    shortTh: 'รอดตีแรก: +โล่',
    accentHex: '#38bdf8',
  },
  OVERCLOCKED_SWARM: {
    id: 'OVERCLOCKED_SWARM',
    nameEn: 'Overclocked Fury',
    nameTh: 'คลุ้มคลั่งโอเวอร์คล็อก',
    descEn: 'Wounded enemies Enrage (+1 ATK permanently when damaged and surviving). Finish threats or redirect them into allies!',
    descTh: 'ศัตรูที่บาดเจ็บแต่ไม่ตายจะคลุ้มคลั่ง (+1 DMG ถาวร) ควรปิดศัตรูให้ตายหรือผลักให้ยิงพวกเดียวกันเอง',
    shortEn: 'Wounded: +1 ATK',
    shortTh: 'บาดเจ็บ: +1 DMG',
    accentHex: '#f87171',
  },
  VOLATILE_CORES: {
    id: 'VOLATILE_CORES',
    nameEn: 'Volatile Cores',
    nameTh: 'แกนระเบิดไม่เสถียร',
    descEn: 'All non-boss enemies detonate on HP death (2 DMG & push neighbors). Chain explosions—but keep them away from Beacons!',
    descTh: 'ศัตรูทั่วไปทุกตัวระเบิดเมื่อตายด้วย HP (2 DMG + ผลักรอบข้าง) ใช้จุดชนวนลูกโซ่ได้ แต่อย่าให้ระเบิดข้างหอสัญญาณ',
    shortEn: 'All Enemies Explode',
    shortTh: 'ศัตรูตายแล้วระเบิด',
    accentHex: '#fb923c',
  },
  HIGH_TIDE: {
    id: 'HIGH_TIDE',
    nameEn: 'Storm Surge',
    nameTh: 'คลื่นพายุซัดกระหน่ำ',
    descEn: 'An extra environmental hazard telegraphs every turn across the arena. Exploit the extra pushes for free environmental kills.',
    descTh: 'ภัยธรรมชาติประจำสมรภูมิเกิดขึ้นเพิ่มอีก +1 จุดทุกเทิร์น ใช้จังหวะผลักศัตรูเข้าไปรับคลื่นเพื่อสังหารฟรี',
    shortEn: '+1 Env Hazard/Turn',
    shortTh: 'ภัยฉาก +1/เทิร์น',
    accentHex: '#22d3ee',
  },
  CORROSIVE_FALLOUT: {
    id: 'CORROSIVE_FALLOUT',
    nameEn: 'Corrosive Fallout',
    nameTh: 'ฝุ่นกรดกัดกร่อน',
    descEn: 'Destroyed structures and cracked mountains spill Acid pools onto nearby tiles (2× incoming damage).',
    descTh: 'สิ่งปลูกสร้างที่พังหรือหินที่แตกจะสาดบ่อกรดลงพื้นรอบข้าง (รับดาเมจ ×2)',
    shortEn: 'Debris Spills Acid',
    shortTh: 'หิน/หอพังสาดกรด',
    accentHex: '#a3e635',
  },
};

export const ALL_MUTATOR_IDS: BattleMutatorId[] = [
  'IRON_ANCHORS',
  'REACTIVE_CARAPACE',
  'OVERCLOCKED_SWARM',
  'VOLATILE_CORES',
  'HIGH_TIDE',
  'CORROSIVE_FALLOUT',
];

export const MAP_ARCHETYPE_META: Record<
  MapArchetype,
  { nameEn: string; nameTh: string; hintEn: string; hintTh: string }
> = {
  BREAKWATER_LINE: {
    nameEn: 'Breakwater Line',
    nameTh: 'แนวเขื่อนชายฝั่ง',
    hintEn: 'Flank trenches & central choke',
    hintTh: 'ร่องน้ำขนาบข้างและจุดบีบกลางฉาก',
  },
  TWIN_BRIDGES: {
    nameEn: 'Twin Causeways',
    nameTh: 'สะพานคู่ข้ามร่องลึก',
    hintEn: 'Split canal with two deadly bridge lanes',
    hintTh: 'คลองลึกตัดกลางพร้อมสะพานสองเลน',
  },
  CITADEL_RING: {
    nameEn: 'Citadel Ring',
    nameTh: 'วงแหวนป้อมสัญญาณ',
    hintEn: 'Central beacon cluster with outer hazard ring',
    hintTh: 'กลุ่มหอสัญญาณกลางฉากล้อมด้วยกับดักรอบนอก',
  },
  CROSSFIRE_YARD: {
    nameEn: 'Crossfire Yard',
    nameTh: 'ลานปะทะแนวทแยง',
    hintEn: 'Diagonal ridges & mines built for domino bumps',
    hintTh: 'แนวโขดหินและทุ่นระเบิดทแยงมุมสำหรับคอมโบชน',
  },
};

export const ALL_MAP_ARCHETYPES: MapArchetype[] = [
  'BREAKWATER_LINE',
  'TWIN_BRIDGES',
  'CITADEL_RING',
  'CROSSFIRE_YARD',
];

export function rollBattleMutators(
  rng: SeededRng,
  opts: { mode: 'CAMPAIGN' | 'ENDLESS'; wave: number; difficulty: 'NORMAL' | 'HARD' | 'IRONMAN'; isBoss: boolean }
): BattleMutatorId[] {
  let count = 0;
  if (opts.mode === 'ENDLESS') {
    if (opts.wave >= 6 || (opts.wave >= 3 && opts.isBoss)) count = 2;
    else if (opts.wave >= 2) count = 1;
  } else {
    if (opts.isBoss && opts.difficulty !== 'NORMAL') count = 2;
    else if (opts.isBoss || opts.difficulty !== 'NORMAL') count = 1;
  }
  if (count <= 0) return [];
  const pool = [...ALL_MUTATOR_IDS];
  const chosen: BattleMutatorId[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = rng.nextInt(pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}

export function getMutatorName(id: BattleMutatorId, locale: Locale): string {
  const def = BATTLE_MUTATORS[id];
  return locale === 'th' ? def.nameTh : def.nameEn;
}

export function getMutatorDesc(id: BattleMutatorId, locale: Locale): string {
  const def = BATTLE_MUTATORS[id];
  return locale === 'th' ? def.descTh : def.descEn;
}

export function getMutatorShort(id: BattleMutatorId, locale: Locale): string {
  const def = BATTLE_MUTATORS[id];
  return locale === 'th' ? def.shortTh : def.shortEn;
}

export function getEnemyTraitLabel(trait: EnemyTrait, locale: Locale): string {
  if (trait === 'ANCHORED') return locale === 'th' ? 'ยึดราก (-1 ผลัก)' : 'Anchored (-1 Push)';
  if (trait === 'REACTIVE_SHIELD') return locale === 'th' ? 'โล่สะท้อน' : 'Reactive Shield';
  if (trait === 'ENRAGE') return locale === 'th' ? 'คลุ้มคลั่ง' : 'Enrage';
  return locale === 'th' ? 'ดูดเลือด' : 'Vampiric';
}
