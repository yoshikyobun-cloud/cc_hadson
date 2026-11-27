import type { Nutrients } from './types';

/**
 * 日本人の食事摂取基準（2025年版）に基づく成人の参考値。
 * - エネルギー: 推定エネルギー必要量
 * - たんぱく質/脂質/炭水化物: 目標量（%エネルギー）の中央値から算出
 * - 食物繊維: 目標量（下限）、食塩相当量: 目標量（上限）
 * - カルシウム・鉄: 推奨量
 * 公式資料で確認のうえ、設定画面で上書きしてください。
 */
export type Sex = 'male' | 'female';
export type Pal = 'low' | 'normal' | 'high';
export const AGE_BANDS = ['18-29', '30-49', '50-64', '65-74', '75+'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];
export const PAL_LABEL: Record<Pal, string> = { low: '低い', normal: 'ふつう', high: '高い' };

const EER: Record<Sex, Record<AgeBand, [number, number, number | null]>> = {
  male: { '18-29': [2250, 2600, 3000], '30-49': [2350, 2750, 3150], '50-64': [2250, 2650, 3000], '65-74': [2100, 2350, 2650], '75+': [1850, 2250, null] },
  female: { '18-29': [1700, 1950, 2250], '30-49': [1750, 2050, 2350], '50-64': [1700, 1950, 2250], '65-74': [1650, 1850, 2050], '75+': [1450, 1750, null] },
};
const PROTEIN_PCT: Record<AgeBand, number> = { '18-29': 16.5, '30-49': 16.5, '50-64': 17, '65-74': 17.5, '75+': 17.5 };
const FIBER: Record<Sex, Record<AgeBand, number>> = {
  male: { '18-29': 20, '30-49': 22, '50-64': 22, '65-74': 21, '75+': 20 },
  female: { '18-29': 18, '30-49': 18, '50-64': 18, '65-74': 18, '75+': 17 },
};
const SALT: Record<Sex, number> = { male: 7.5, female: 6.5 };
const CALCIUM: Record<Sex, Record<AgeBand, number>> = {
  male: { '18-29': 800, '30-49': 750, '50-64': 750, '65-74': 750, '75+': 750 },
  female: { '18-29': 650, '30-49': 650, '50-64': 650, '65-74': 650, '75+': 600 },
};
const IRON: Record<Sex, Record<AgeBand, number>> & { femaleMenstrual: Partial<Record<AgeBand, number>> } = {
  male: { '18-29': 7.0, '30-49': 7.5, '50-64': 7.0, '65-74': 7.0, '75+': 6.5 },
  female: { '18-29': 6.0, '30-49': 6.0, '50-64': 6.0, '65-74': 6.0, '75+': 5.5 },
  femaleMenstrual: { '18-29': 10.0, '30-49': 10.5, '50-64': 10.5 },
};

export interface Profile {
  sex: Sex;
  age: AgeBand;
  pal: Pal;
  menstruation: boolean;
}

export const DEFAULT_PROFILE: Profile = { sex: 'female', age: '30-49', pal: 'normal', menstruation: true };

export function computeTargets(p: Profile): Nutrients {
  const eerRow = EER[p.sex][p.age];
  const idx = p.pal === 'low' ? 0 : p.pal === 'normal' ? 1 : 2;
  const energy = eerRow[idx] ?? eerRow[1]!;
  const iron = p.sex === 'female' && p.menstruation && IRON.femaleMenstrual[p.age] ? IRON.femaleMenstrual[p.age]! : IRON[p.sex][p.age];
  return {
    energy,
    protein: round1((energy * PROTEIN_PCT[p.age]) / 100 / 4),
    fat: round1((energy * 0.25) / 9),
    carb: round1((energy * 0.575) / 4),
    fiber: FIBER[p.sex][p.age],
    salt: SALT[p.sex],
    calcium: CALCIUM[p.sex][p.age],
    iron,
  };
}

export function effectiveTargets(p: Profile, overrides: Partial<Nutrients>): Nutrients {
  const base = computeTargets(p);
  for (const [k, v] of Object.entries(overrides)) if (typeof v === 'number' && v > 0) base[k as keyof Nutrients] = v;
  return base;
}

function round1(v: number) {
  return Math.round(v * 10) / 10;
}
