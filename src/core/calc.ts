import { addFull } from './nutrients';
import {
  FRY_METHODS, METHOD_LABEL, OIL_ABSORPTION, STIRFRY_OIL_RATE, detectMethods, findVariant, isRawFood,
} from './methods';
import { isGross, toGrams, type GramResult } from './units';
import type { Food, FullNutrients, Ingredient, IngredientRole, MethodKey, Recipe } from './types';

export const FRYING_OIL_CODE = '14006';
export const WATER_CODE = '00000';

export interface FoodDB {
  byCode: Map<string, Food>;
  byBase: Map<string, Food[]>;
  version: string;
}

export function buildFoodDB(foods: Food[], version: string): FoodDB {
  const byCode = new Map<string, Food>();
  const byBase = new Map<string, Food[]>();
  for (const f of foods) {
    byCode.set(f.code, f);
    const arr = byBase.get(f.base) ?? [];
    arr.push(f);
    byBase.set(f.base, arr);
  }
  if (!byCode.has(WATER_CODE)) {
    const water: Food = { code: WATER_CODE, grp: '00', name: '水（栄養価なし）', base: '水', method: '', refuse: 0, wcr: null, v: {} };
    byCode.set(WATER_CODE, water);
  }
  return { byCode, byBase, version };
}

export interface IngredientCalc {
  id: string;
  food: Food | null;
  variant: Food | null;
  method: MethodKey | null;
  methodLabel: string;
  methodAuto: boolean;
  role: Exclude<IngredientRole, 'auto'>;
  roleAuto: boolean;
  grams: GramResult;
  gross: boolean;
  /** 生の可食部重量 */
  edible: number | null;
  /** 実際に食べる（成分表バリアント状態の）重量 */
  intake: number | null;
  wcr: number | null;
  addedOil: number;
  oilDeducted: number;
  nutrients: FullNutrients;
  notes: string[];
  warnings: string[];
}

export interface RecipeCalc {
  total: FullNutrients;
  perServing: FullNutrients;
  items: IngredientCalc[];
  warnings: string[];
}

const ZERO_COLS = new Set(['REFUSE']);

function scaled(food: Food, grams: number): FullNutrients {
  const out: FullNutrients = {};
  for (const [c, v] of Object.entries(food.v)) {
    if (v == null || ZERO_COLS.has(c)) continue;
    out[c] = (v * grams) / 100;
  }
  return out;
}

const BROTH_RE = /味噌汁|みそ汁|汁|スープ|カレー|シチュー|鍋|煮込み|ポトフ|ポタージュ|ミネストローネ|雑炊|おじや|リゾット|チゲ|ブイヤベース|おでん/;
export function detectEatBroth(title: string, tags: string[] = []): boolean {
  return BROTH_RE.test(title) || tags.some((t) => BROTH_RE.test(t));
}

function autoRole(ing: Ingredient, food: Food | null, grams: number | null, hasFry: boolean): Exclude<IngredientRole, 'auto'> {
  const dn = ing.displayName;
  if (/揚げ油/.test(dn)) return 'frying_oil';
  if (/(ゆで|茹で|ゆがき|下ゆで)(用|湯|汁用)|ゆで湯|茹で湯|ゆでる用|茹でる用/.test(dn)) return 'boil_water';
  if (food?.grp === '14' && hasFry && (ing.unit === '適量' || ing.unit === '適宜' || (grams ?? 0) >= 150)) return 'frying_oil';
  return 'normal';
}

export function calcRecipe(recipe: Pick<Recipe, 'ingredients' | 'steps' | 'servings' | 'eatBroth'>, db: FoodDB): RecipeCalc {
  const foods = recipe.ingredients.map((ing) => (ing.foodCode ? db.byCode.get(ing.foodCode) ?? null : null));
  const detected = detectMethods(recipe.ingredients.map((ing, i) => ({ ing, food: foods[i] })), recipe.steps);
  const methods = recipe.ingredients.map((ing, i) => (ing.method !== 'auto' ? ing.method : detected[i]));
  const hasFry = methods.some((m) => m && FRY_METHODS.includes(m));
  const warnings: string[] = [];

  const items: IngredientCalc[] = recipe.ingredients.map((ing, i) => {
    const food = foods[i];
    const notes: string[] = [];
    const w: string[] = [];
    const grams = toGrams(ing, food);
    const roleAuto = ing.role === 'auto';
    const role = roleAuto ? autoRole(ing, food, grams.grams, hasFry) : (ing.role as Exclude<IngredientRole, 'auto'>);
    const base: IngredientCalc = {
      id: ing.id, food, variant: null, method: null, methodLabel: '', methodAuto: ing.method === 'auto', role, roleAuto,
      grams, gross: isGross(ing, food), edible: null, intake: null, wcr: null, addedOil: 0, oilDeducted: 0,
      nutrients: {}, notes, warnings: w,
    };
    if (!food) {
      if (ing.displayName.trim()) w.push('成分表の食品が未選択です');
      return base;
    }
    if (role !== 'normal') {
      notes.push(role === 'frying_oil' ? '揚げ油は計算対象外（吸油分は揚げ物側で計上）' : role === 'boil_water' ? 'ゆで用のため計算対象外' : '計算対象外');
      return base;
    }
    if (grams.grams == null) {
      w.push(grams.note ?? '分量をgに換算できません');
      return base;
    }
    if (grams.source === 'default' && grams.note) notes.push(grams.note);
    const edible = base.gross ? (grams.grams * (100 - food.refuse)) / 100 : grams.grams;
    base.edible = edible;
    if (base.gross && food.refuse > 0) notes.push(`廃棄率${food.refuse}% → 可食部${round1(edible)}g`);

    // 調理済み食品を直接選んだ場合はそのまま
    if (!isRawFood(food)) {
      base.variant = food;
      base.intake = edible;
      base.methodLabel = food.method || '調理済み';
      base.methodAuto = false;
      base.nutrients = scaled(food, edible);
      return base;
    }
    let method: MethodKey = methods[i] ?? 'raw';
    if (recipe.eatBroth && (method === 'boil' || method === 'simmer')) {
      notes.push('煮汁ごと食べるため生の成分値で計算');
      method = 'raw';
    }
    base.method = method;
    base.methodLabel = METHOD_LABEL[method];
    let variant = findVariant(food, method, db.byBase);
    if (!variant) {
      notes.push(`成分表に「${METHOD_LABEL[method]}」が無いため生の値で計算`);
      variant = food;
    }
    base.variant = variant;
    if (variant !== food && /から揚げ|天ぷら|フライ/.test(variant.method)) {
      notes.push(`成分表の「${variant.method}」は衣・下味を含む値です。衣や下味の材料を「対象外」にすると二重計上を防げます`);
    }
    if (variant !== food) {
      const rate = variant.wcr;
      if (rate == null) {
        w.push('重量変化率が不明なため100%で計算');
      } else {
        notes.push(`重量変化率${rate}%`);
      }
      base.wcr = rate ?? 100;
      base.intake = (edible * (rate ?? 100)) / 100;
    } else {
      base.intake = edible;
    }
    base.nutrients = scaled(variant, base.intake);
    // 揚げ物で揚げデータが無い → 吸油分を加算
    if (FRY_METHODS.includes(method) && variant === food) {
      const oil = db.byCode.get(FRYING_OIL_CODE);
      const rate = OIL_ABSORPTION[method] ?? 0.06;
      if (oil) {
        base.addedOil = edible * rate;
        base.nutrients = addFull(base.nutrients, scaled(oil, base.addedOil));
        notes.push(`吸油率${Math.round(rate * 100)}% → 油${round1(base.addedOil)}gを加算`);
      }
    }
    return base;
  });

  // 「油いため」バリアントは植物油を含むため、レシピ中の炒め油から吸油分を差し引く（二重計上防止）
  const absorbed = items.reduce(
    (s, it) => s + (it.variant && it.variant !== it.food && /油いため|ソテー/.test(it.variant.method) ? (it.edible ?? 0) * STIRFRY_OIL_RATE : 0),
    0,
  );
  if (absorbed > 0) {
    const oils = items.filter((it) => it.role === 'normal' && it.food?.grp === '14' && it.food && isRawFood(it.food) && (it.intake ?? 0) > 0);
    const oilTotal = oils.reduce((s, it) => s + (it.intake ?? 0), 0);
    if (oilTotal > 0) {
      const ded = Math.min(absorbed, oilTotal);
      for (const it of oils) {
        const d = (ded * (it.intake ?? 0)) / oilTotal;
        it.oilDeducted = d;
        it.intake = (it.intake ?? 0) - d;
        it.nutrients = scaled(it.variant ?? it.food!, it.intake);
        it.notes.push(`炒め物の吸油分${round1(d)}gは具材側で計上済み`);
      }
    }
  }

  let total: FullNutrients = {};
  for (const it of items) {
    total = addFull(total, it.nutrients);
    for (const x of it.warnings) warnings.push(`${recipe.ingredients.find((g) => g.id === it.id)?.displayName || '(無名)'}: ${x}`);
  }
  const servings = Math.max(1, recipe.servings || 1);
  const perServing: FullNutrients = {};
  for (const [c, v] of Object.entries(total)) perServing[c] = v / servings;
  return { total, perServing, items, warnings };
}

function round1(v: number) {
  return Math.round(v * 10) / 10;
}
