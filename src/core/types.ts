/** 成分表の食品（本表）1行 */
export interface Food {
  code: string;
  grp: string;
  name: string;
  /** 調理法を除いたベース名（バリアント探索キー） */
  base: string;
  /** 名前末尾の調理法トークン（生/ゆで/焼き/...、無ければ ''） */
  method: string;
  /** 廃棄率 % */
  refuse: number;
  /** 重量変化率 %（調理後食品のみ。表12） */
  wcr: number | null;
  /** 成分値（可食部100gあたり、列名→値） */
  v: Record<string, number | null>;
}

export type NutrientKey = 'energy' | 'protein' | 'fat' | 'carb' | 'fiber' | 'salt' | 'calcium' | 'iron';
export type Nutrients = Record<NutrientKey, number>;
/** 全成分（本表の列名 → 値） */
export type FullNutrients = Record<string, number>;

export type MethodKey =
  | 'raw' | 'boil' | 'simmer' | 'grill' | 'stirfry' | 'steam' | 'microwave'
  | 'deepfry' | 'karaage' | 'tempura' | 'furai' | 'sufry' | 'rice';

export type IngredientRole = 'auto' | 'normal' | 'frying_oil' | 'boil_water' | 'excluded';
export type WeightMode = 'auto' | 'gross' | 'net';

export interface Ingredient {
  id: string;
  /** 選択した成分表食品コード（基本は生/乾の状態） */
  foodCode: string | null;
  /** レシピ上の表示名（例: 鶏もも肉） */
  displayName: string;
  /** 分量（"1/2", "1と1/2", "200" など） */
  amountText: string;
  unit: string;
  weightMode: WeightMode;
  role: IngredientRole;
  method: 'auto' | MethodKey;
  /** 単位換算できない場合に手入力するグラム */
  gramsOverride?: number | null;
}

export interface Step {
  text: string;
  imageId?: string | null;
}

export type Category = '主食' | '主菜' | '副菜' | '汁物' | 'デザート' | 'その他';

export interface Recipe {
  id: string;
  title: string;
  servings: number;
  category: Category;
  categoryAuto: boolean;
  /** 煮汁ごと食べる */
  eatBroth: boolean;
  eatBrothAuto: boolean;
  ingredients: Ingredient[];
  steps: Step[];
  thumbImageId?: string | null;
  manualTags: string[];
  /** 削除した自動タグ */
  suppressedTags: string[];
  /** 保存時に計算した自動タグ */
  autoTags: string[];
  /** 1食分の栄養（キャッシュ） */
  nutrition: FullNutrients | null;
  nutritionVersion: string | null;
  createdAt: number;
  updatedAt: number;
}

export type Meal = 0 | 1 | 2;
export const MEAL_LABELS = ['朝食', '昼食', '夕食'] as const;

export interface MenuItem {
  id: string;
  date: string; // YYYY-MM-DD
  meal: Meal;
  recipeId: string;
  multiplier: number;
  sort: number;
}
