import { ALIASES } from './aliases';
import type { FoodDB } from './calc';
import { isRawFood } from './methods';
import { norm } from './text';
import type { Food } from './types';

interface Indexed {
  food: Food;
  n: string;
}

export class FoodSearch {
  private items: Indexed[];
  private aliasMap = new Map<string, string[]>();

  constructor(private db: FoodDB) {
    this.items = [...db.byCode.values()].map((food) => ({ food, n: norm(food.name) }));
    for (const a of ALIASES) for (const k of a.keys) this.aliasMap.set(norm(k), a.codes);
  }

  /** 表示名から既定の食品を推定 */
  guess(displayName: string): Food | null {
    const r = this.search(displayName, 1);
    return r[0] ?? null;
  }

  search(q: string, limit = 30): Food[] {
    const nq = norm(q.replace(/[（(].*?[)）]/g, ''));
    if (!nq) return [];
    const scored = new Map<string, number>();
    const add = (f: Food, s: number) => scored.set(f.code, Math.max(scored.get(f.code) ?? -Infinity, s));
    // 別名辞書: 完全一致 > 前方/部分一致
    for (const [k, codes] of this.aliasMap) {
      let s = 0;
      if (k === nq) s = 1000;
      else if (nq.includes(k) && k.length >= 2) s = 600 + k.length * 10;
      else if (k.startsWith(nq) && nq.length >= 1) s = 500;
      if (!s) continue;
      codes.forEach((c, i) => {
        const f = this.db.byCode.get(c);
        if (f) add(f, s - i);
      });
    }
    // 成分表名の部分一致（全語を含む）
    const words = q.normalize('NFKC').split(/[\s　]+/).map(norm).filter(Boolean);
    for (const it of this.items) {
      if (!words.every((w) => it.n.includes(w))) continue;
      let s = 200 - it.n.length * 0.5;
      const pos = it.n.indexOf(words[0]);
      if (pos === 0) s += 30;
      if (isRawFood(it.food)) s += 20;
      if (/生$/.test(it.food.name)) s += 10;
      add(it.food, s);
    }
    return [...scored.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([c]) => this.db.byCode.get(c)!);
  }
}

/** 成分表名を読みやすく（＜＞（）類の接頭辞を除去） */
export function shortFoodName(name: string): string {
  return name.replace(/^＜[^＞]*＞　?/, '').replace(/（[^）]*類）　?/g, '').replace(/　/g, ' ').trim();
}
