import { KEY_NUTRIENTS, addKey, emptyNutrients } from './nutrients';
import { judgeAll, type Status } from './judge';
import type { Category, Meal, NutrientKey, Nutrients } from './types';

export interface DayEntry {
  itemId: string;
  meal: Meal;
  recipeId: string;
  title: string;
  category: Category;
  nutrients: Nutrients; // 倍率適用済み
}

export interface Candidate {
  recipeId: string;
  title: string;
  category: Category;
  nutrients: Nutrients; // 1食分
}

export interface Suggestion {
  kind: 'replace' | 'add' | 'remove';
  /** 差し替え/削除対象 */
  target?: DayEntry;
  candidate?: Candidate;
  meal: Meal;
  after: Nutrients;
  afterStatus: Record<NutrientKey, Status>;
  /** 改善量（スコア差。大きいほど良い） */
  gain: number;
  reason: string;
}

const WEIGHT: Record<NutrientKey, number> = { energy: 3, protein: 1.5, fat: 1.5, carb: 1.5, fiber: 1, salt: 2, calcium: 1, iron: 1 };

/** 目標との距離（小さいほど良い） */
export function distance(n: Nutrients, t: Nutrients): number {
  let s = 0;
  for (const d of KEY_NUTRIENTS) {
    if (!(t[d.key] > 0)) continue;
    const r = n[d.key] / t[d.key];
    let p = 0;
    if (d.judge === 'both') p = (r - 1) ** 2;
    else if (d.judge === 'upper') p = Math.max(0, r - 1) ** 2;
    else p = Math.max(0, 1 - r) ** 2;
    s += WEIGHT[d.key] * p;
  }
  return s;
}

function countIssues(st: Record<NutrientKey, Status>) {
  return Object.values(st).filter((s) => s !== 'ok').length;
}

function sum(entries: DayEntry[]): Nutrients {
  return entries.reduce((a, e) => addKey(a, e.nutrients), emptyNutrients());
}

function describe(before: Record<NutrientKey, Status>, after: Record<NutrientKey, Status>): string {
  const fixed = KEY_NUTRIENTS.filter((d) => before[d.key] !== 'ok' && after[d.key] === 'ok').map((d) => d.label);
  const broke = KEY_NUTRIENTS.filter((d) => before[d.key] === 'ok' && after[d.key] !== 'ok').map((d) => d.label);
  const parts = [];
  if (fixed.length) parts.push(`${fixed.join('・')}が目標範囲に`);
  if (broke.length) parts.push(`${broke.join('・')}が範囲外に`);
  return parts.join('／') || '目標に近づきます';
}

/**
 * 1日の献立に対するレコメンド。
 * - 超過項目がある: 超過への寄与が大きい料理を特定し、同カテゴリの登録レシピとの差し替え（または削除）を提案
 * - 不足項目がある: 不足を最も埋め、他の項目を新たに範囲外にしにくいレシピの追加を提案
 */
export function recommend(day: DayEntry[], target: Nutrients, recipes: Candidate[], limit = 6): Suggestion[] {
  const cur = sum(day);
  const curSt = judgeAll(cur, target);
  const curD = distance(cur, target);
  const curIssues = countIssues(curSt);
  const over = KEY_NUTRIENTS.filter((d) => curSt[d.key] === 'over');
  const under = KEY_NUTRIENTS.filter((d) => curSt[d.key] === 'under');
  const out: Suggestion[] = [];
  const dayRecipeIds = new Set(day.map((e) => e.recipeId));

  const push = (s: Omit<Suggestion, 'afterStatus' | 'gain' | 'reason'>) => {
    const afterStatus = judgeAll(s.after, target);
    const d = distance(s.after, target);
    // 範囲外の項目数を減らすことを最優先し、次に距離
    const gain = (curIssues - countIssues(afterStatus)) * 10 + (curD - d);
    if (gain <= 0) return;
    out.push({ ...s, afterStatus, gain, reason: describe(curSt, afterStatus) });
  };

  if (over.length) {
    // 超過への寄与度
    const ranked = day
      .map((e) => ({
        e,
        contrib: over.reduce((s, d) => s + e.nutrients[d.key] / Math.max(1e-9, cur[d.key] - target[d.key]), 0),
      }))
      .sort((a, b) => b.contrib - a.contrib)
      .slice(0, 3);
    for (const { e } of ranked) {
      const without = addKey(cur, e.nutrients, -1);
      push({ kind: 'remove', target: e, meal: e.meal, after: without });
      for (const c of recipes) {
        if (c.recipeId === e.recipeId || c.category !== e.category) continue;
        push({ kind: 'replace', target: e, candidate: c, meal: e.meal, after: addKey(without, c.nutrients) });
      }
    }
  }
  if (under.length) {
    // 料理数が最も少ない食事枠へ追加
    const counts = [0, 0, 0];
    for (const e of day) counts[e.meal]++;
    const meal = counts.indexOf(Math.min(...counts)) as Meal;
    for (const c of recipes) {
      if (dayRecipeIds.has(c.recipeId)) continue;
      push({ kind: 'add', candidate: c, meal, after: addKey(cur, c.nutrients) });
    }
  }
  out.sort((a, b) => b.gain - a.gain);
  // 同じ候補レシピの重複を除く
  const seen = new Set<string>();
  return out.filter((s) => {
    const k = `${s.kind}:${s.target?.itemId ?? ''}:${s.candidate?.recipeId ?? ''}`;
    const k2 = s.candidate?.recipeId ?? `rm:${s.target?.itemId}`;
    if (seen.has(k) || seen.has(k2)) return false;
    seen.add(k);
    seen.add(k2);
    return true;
  }).slice(0, limit);
}
