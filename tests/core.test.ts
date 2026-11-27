import { describe, expect, it } from 'vitest';
import { calcRecipe } from '../src/core/calc';
import { FoodSearch } from '../src/core/foodSearch';
import { judgeOne } from '../src/core/judge';
import { detectMethods } from '../src/core/methods';
import { recommend, type Candidate, type DayEntry } from '../src/core/recommend';
import { guessCategory, autoTags } from '../src/core/tags';
import { computeTargets } from '../src/core/targets';
import { parseAmount } from '../src/core/text';
import type { Ingredient, Recipe } from '../src/core/types';
import { toGrams } from '../src/core/units';
import { loadFoodDB } from './loadFoods';

const db = loadFoodDB();
let n = 0;
function ing(foodCode: string, displayName: string, amountText: string, unit: string, extra: Partial<Ingredient> = {}): Ingredient {
  return { id: `i${n++}`, foodCode, displayName, amountText, unit, weightMode: 'auto', role: 'auto', method: 'auto', ...extra };
}
function recipe(ingredients: Ingredient[], steps: string[], extra: Partial<Recipe> = {}) {
  return { ingredients, steps: steps.map((text) => ({ text })), servings: 1, eatBroth: false, ...extra };
}

describe('text', () => {
  it('parses amounts', () => {
    expect(parseAmount('1/2')).toBe(0.5);
    expect(parseAmount('1と1/2')).toBe(1.5);
    expect(parseAmount('２')).toBe(2);
    expect(parseAmount('2~3')).toBe(2.5);
    expect(parseAmount('abc')).toBeNull();
  });
});

describe('units', () => {
  it('converts spoons with density', () => {
    expect(toGrams(ing('17007', '醤油', '1', '大さじ'), db.byCode.get('17007')).grams).toBeCloseTo(18);
    expect(toGrams(ing('17012', '塩', '1', '小さじ'), db.byCode.get('17012')).grams).toBeCloseTo(6);
    expect(toGrams(ing('17012', '塩', '', '少々')).grams).toBe(0.5);
  });
  it('converts pieces', () => {
    expect(toGrams(ing('06153', '玉ねぎ', '1/2', '個')).grams).toBe(100);
    expect(toGrams(ing('06153', '玉ねぎ', '', '適量')).grams).toBeNull();
  });
});

describe('refuse (可食部)', () => {
  it('applies refuse rate for gross weight', () => {
    const r = calcRecipe(recipe([ing('06263', 'ブロッコリー', '100', 'g')], ['ブロッコリーを小房に分ける']), db);
    const f = db.byCode.get('06263')!;
    expect(r.items[0].edible).toBeCloseTo(100 - f.refuse);
    expect(r.perServing.ENERC_KCAL).toBeCloseTo(((100 - f.refuse) * f.v.ENERC_KCAL!) / 100);
  });
  it('net mode skips refuse', () => {
    const r = calcRecipe(recipe([ing('06263', 'ブロッコリー', '100', 'g', { weightMode: 'net' })], []), db);
    expect(r.items[0].edible).toBe(100);
  });
});

describe('cooking method', () => {
  it('detects boil and uses boiled variant with weight change rate', () => {
    const r = calcRecipe(recipe([ing('06263', 'ブロッコリー', '100', 'g')], ['ブロッコリーを塩ゆでする。']), db);
    const it0 = r.items[0];
    expect(it0.variant?.code).toBe('06264');
    expect(it0.intake).toBeCloseTo((it0.edible! * 111) / 100);
  });
  it('eatBroth uses raw values for boiled/simmered', () => {
    const r = calcRecipe(
      recipe([ing('06134', '大根', '100', 'g'), ing('17045', '味噌', '1', '大さじ')], ['大根を煮る。', '味噌を溶く'], { eatBroth: true }),
      db,
    );
    expect(r.items[0].variant?.code).toBe('06134');
  });
  it('karaage uses から揚げ variant and excludes frying oil', () => {
    const r = calcRecipe(
      recipe(
        [ing('11221', '鶏もも肉', '1', '枚'), ing('14006', '揚げ油', '', '適量'), ing('02034', '片栗粉', '2', '大さじ')],
        ['鶏もも肉を一口大に切る。', '片栗粉をまぶして170℃の揚げ油でからりと揚げる。唐揚げの完成'],
      ),
      db,
    );
    expect(r.items[0].variant?.method).toBe('から揚げ');
    expect(r.items[1].role).toBe('frying_oil');
    expect(r.items[1].intake).toBeNull();
  });
  it('adds absorbed oil when fried variant is missing', () => {
    const r = calcRecipe(recipe([ing('06191', 'なす', '1', '本'), ing('14006', '揚げ油', '', '適量')], ['なすを素揚げする']), db);
    const it0 = r.items[0];
    if (it0.variant === it0.food) expect(it0.addedOil).toBeGreaterThan(0);
    else expect(it0.variant?.method).toMatch(/揚げ/);
  });
  it('does not treat フライパン as フライ', () => {
    const m = detectMethods([{ ing: ing('06153', '玉ねぎ', '1', '個') }], [{ text: 'フライパンで玉ねぎを炒める' }]);
    expect(m[0]).toBe('stirfry');
  });
  it('applies verb to previous sentence mentions', () => {
    const m = detectMethods(
      [{ ing: ing('06212', 'にんじん', '1', '本') }, { ing: ing('06153', '玉ねぎ', '1', '個') }],
      [{ text: 'にんじんと玉ねぎを切る。それをフライパンで炒める' }],
    );
    expect(m).toEqual(['stirfry', 'stirfry']);
  });
  it('rice: 1合 + 炊く → めし', () => {
    const r = calcRecipe(recipe([ing('01083', '米', '1', '合')], ['米を研いで炊く']), db);
    expect(r.items[0].variant?.code).toBe('01088');
    expect(r.items[0].intake).toBeCloseTo(150 * 2.1);
  });
  it('deducts stir-fry oil absorbed by 油いため variant', () => {
    const r = calcRecipe(
      recipe([ing('06267', 'ほうれん草', '200', 'g', { weightMode: 'net' }), ing('14006', 'サラダ油', '1', '大さじ')], ['ほうれん草を油で炒める']),
      db,
    );
    expect(r.items[0].variant?.method).toBe('油いため');
    expect(r.items[1].oilDeducted).toBeCloseTo(10);
  });
});

describe('judge', () => {
  const t = computeTargets({ sex: 'male', age: '30-49', pal: 'normal', menstruation: false });
  it('both-sided ±10%', () => {
    expect(judgeOne('energy', t.energy * 1.09, t.energy)).toBe('ok');
    expect(judgeOne('energy', t.energy * 1.1, t.energy)).toBe('over');
    expect(judgeOne('energy', t.energy * 0.9, t.energy)).toBe('under');
  });
  it('salt only upper, fiber only lower', () => {
    expect(judgeOne('salt', 1, t.salt)).toBe('ok');
    expect(judgeOne('salt', t.salt * 1.2, t.salt)).toBe('over');
    expect(judgeOne('fiber', 100, t.fiber)).toBe('ok');
    expect(judgeOne('fiber', 1, t.fiber)).toBe('under');
  });
});

describe('recommend', () => {
  const t = computeTargets({ sex: 'female', age: '30-49', pal: 'normal', menstruation: true });
  const N = (energy: number, salt = 1, extra = {}) => ({ energy, protein: energy * 0.04, fat: energy * 0.028, carb: energy * 0.14, fiber: 6, salt, calcium: 220, iron: 3.5, ...extra });
  const day: DayEntry[] = [
    { itemId: 'a', meal: 0, recipeId: 'r1', title: 'ごはん', category: '主食', nutrients: N(500) },
    { itemId: 'b', meal: 1, recipeId: 'r2', title: 'とんかつ', category: '主菜', nutrients: N(1200, 3) },
    { itemId: 'c', meal: 2, recipeId: 'r3', title: 'ラーメン', category: '主食', nutrients: N(900, 6) },
  ];
  const cands: Candidate[] = [
    { recipeId: 'r4', title: '焼き魚', category: '主菜', nutrients: N(250, 1) },
    { recipeId: 'r5', title: 'ざるそば', category: '主食', nutrients: N(400, 2) },
    { recipeId: 'r6', title: 'サラダ', category: '副菜', nutrients: N(80, 0.3) },
  ];
  it('suggests replacements for over', () => {
    const s = recommend(day, t, cands);
    expect(s.length).toBeGreaterThan(0);
    expect(s[0].kind === 'replace' || s[0].kind === 'remove').toBe(true);
  });
  it('suggests additions for under', () => {
    const s = recommend([day[0]], t, cands);
    expect(s.some((x) => x.kind === 'add')).toBe(true);
  });
});

describe('search & tags', () => {
  const fs = new FoodSearch(db);
  it('finds via alias', () => {
    expect(fs.search('鶏もも肉')[0].code).toBe('11221');
    expect(fs.search('玉ねぎ')[0].code).toBe('06153');
    expect(fs.search('ブロッコリー')[0].code).toBe('06263');
  });
  it('auto tags & category', () => {
    const rec = recipe(
      [ing('11221', '鶏もも肉', '300', 'g'), ing('17007', '醤油', '2', '大さじ'), ing('14006', '揚げ油', '', '適量')],
      ['鶏もも肉を唐揚げにする'],
      { servings: 2 },
    );
    const r = calcRecipe(rec, db);
    const cat = guessCategory('鶏の唐揚げ', r, 2);
    expect(cat).toBe('主菜');
    const tags = autoTags({ title: '鶏の唐揚げ', category: cat, ingredients: rec.ingredients, servings: 2 }, r);
    expect(tags).toContain('鶏肉');
    expect(tags).toContain('唐揚げ');
    expect(tags).toContain('高たんぱく');
  });
});
