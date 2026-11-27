import { KEY_NUTRIENTS } from './nutrients';
import type { NutrientKey, Nutrients } from './types';

export type Status = 'ok' | 'over' | 'under';
export const TOLERANCE = 0.1;

export function judgeOne(key: NutrientKey, actual: number, target: number): Status {
  if (!(target > 0)) return 'ok';
  const def = KEY_NUTRIENTS.find((d) => d.key === key)!;
  const r = actual / target;
  // ±10%未満なら OK、±10%以上なら NG
  if (def.judge !== 'lower' && r >= 1 + TOLERANCE) return 'over';
  if (def.judge !== 'upper' && r <= 1 - TOLERANCE) return 'under';
  return 'ok';
}

export function judgeAll(actual: Nutrients, target: Nutrients): Record<NutrientKey, Status> {
  const out = {} as Record<NutrientKey, Status>;
  for (const d of KEY_NUTRIENTS) out[d.key] = judgeOne(d.key, actual[d.key], target[d.key]);
  return out;
}

export function hasIssue(st: Record<NutrientKey, Status>): boolean {
  return Object.values(st).some((s) => s !== 'ok');
}
