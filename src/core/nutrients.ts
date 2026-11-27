import type { FullNutrients, NutrientKey, Nutrients } from './types';

export type JudgeMode = 'both' | 'upper' | 'lower';

export interface NutrientDef {
  key: NutrientKey;
  col: string;
  label: string;
  short: string;
  unit: string;
  judge: JudgeMode;
  digits: number;
}

/** top画面・判定に使う主要8項目 */
export const KEY_NUTRIENTS: NutrientDef[] = [
  { key: 'energy', col: 'ENERC_KCAL', label: 'エネルギー', short: 'E', unit: 'kcal', judge: 'both', digits: 0 },
  { key: 'protein', col: 'PROT_', label: 'たんぱく質', short: 'P', unit: 'g', judge: 'both', digits: 1 },
  { key: 'fat', col: 'FAT_', label: '脂質', short: 'F', unit: 'g', judge: 'both', digits: 1 },
  { key: 'carb', col: 'CHOCDF_', label: '炭水化物', short: 'C', unit: 'g', judge: 'both', digits: 1 },
  { key: 'fiber', col: 'FIB_', label: '食物繊維', short: '繊維', unit: 'g', judge: 'lower', digits: 1 },
  { key: 'salt', col: 'NACL_EQ', label: '食塩相当量', short: '塩', unit: 'g', judge: 'upper', digits: 1 },
  { key: 'calcium', col: 'CA', label: 'カルシウム', short: 'Ca', unit: 'mg', judge: 'lower', digits: 0 },
  { key: 'iron', col: 'FE', label: '鉄', short: 'Fe', unit: 'mg', judge: 'lower', digits: 1 },
];

export const NUTRIENT_BY_KEY = Object.fromEntries(KEY_NUTRIENTS.map((d) => [d.key, d])) as Record<NutrientKey, NutrientDef>;

export function emptyNutrients(): Nutrients {
  return { energy: 0, protein: 0, fat: 0, carb: 0, fiber: 0, salt: 0, calcium: 0, iron: 0 };
}

export function toKey(full: FullNutrients | null | undefined): Nutrients {
  const n = emptyNutrients();
  if (!full) return n;
  for (const d of KEY_NUTRIENTS) n[d.key] = full[d.col] ?? 0;
  return n;
}

export function addFull(a: FullNutrients, b: FullNutrients, k = 1): FullNutrients {
  const out: FullNutrients = { ...a };
  for (const [c, v] of Object.entries(b)) out[c] = (out[c] ?? 0) + v * k;
  return out;
}

export function addKey(a: Nutrients, b: Nutrients, k = 1): Nutrients {
  const out = { ...a };
  for (const d of KEY_NUTRIENTS) out[d.key] += b[d.key] * k;
  return out;
}

export function fmt(v: number, digits: number): string {
  return v.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
