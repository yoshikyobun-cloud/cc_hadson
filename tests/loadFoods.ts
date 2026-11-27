import { DatabaseSync } from 'node:sqlite';
import { buildFoodDB, type FoodDB } from '../src/core/calc';
import type { Food } from '../src/core/types';

let cached: FoodDB | null = null;
export function loadFoodDB(): FoodDB {
  if (cached) return cached;
  const db = new DatabaseSync('public/foods.sqlite', { readOnly: true });
  const rows = db.prepare('SELECT * FROM foods').all() as Record<string, unknown>[];
  const foods: Food[] = rows.map(rowToFood);
  cached = buildFoodDB(foods, 'test');
  return cached;
}

const META = new Set(['code', 'grp', 'idx', 'name', 'base', 'method', 'wcr', 'wcr_batter', 'note', 'REFUSE']);
export function rowToFood(r: Record<string, unknown>): Food {
  const v: Record<string, number | null> = {};
  for (const [k, x] of Object.entries(r)) if (!META.has(k)) v[k] = x as number | null;
  return {
    code: r.code as string, grp: r.grp as string, name: r.name as string, base: r.base as string,
    method: (r.method as string) ?? '', refuse: (r.REFUSE as number) ?? 0, wcr: (r.wcr as number) ?? null, v,
  };
}
