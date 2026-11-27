import { parseAmount } from './text';
import type { Food, Ingredient } from './types';

export const VOLUME_UNITS: Record<string, number> = { ml: 1, cc: 1, 大さじ: 15, 小さじ: 5, カップ: 200, 合: 180 };
export const WEIGHT_UNITS: Record<string, number> = { g: 1, kg: 1000 };
export const PINCH_UNITS: Record<string, number> = { 少々: 0.5, ひとつまみ: 1 };
export const VAGUE_UNITS = ['適量', '適宜'];
export const COUNT_UNITS = ['個', '本', '枚', '片', '切れ', '株', '束', '袋', 'パック', '丁', '玉', '杯', '膳', 'cm'];

export const ALL_UNITS = ['g', 'kg', 'ml', '大さじ', '小さじ', 'カップ', '合', ...COUNT_UNITS, '少々', 'ひとつまみ', '適量'];

/** 比重 (g/ml)。キーワードは表示名または成分表名に含まれるもの。上から順に判定 */
const DENSITY: [RegExp, number][] = [
  [/米|こめ/, 0.85],
  [/はちみつ|蜂蜜/, 1.4],
  [/しょうゆ|醤油|みそ|味噌|ソース|みりん|味醂|オイスター|豆板醤|コチュジャン|甜麺醤/, 1.2],
  [/(食)?塩/, 1.2],
  [/グラニュー/, 0.8],
  [/砂糖|上白糖|三温糖|きび糖/, 0.6],
  [/油|オイル|バター|マヨネーズ|マーガリン/, 0.8],
  [/小麦粉|薄力粉|強力粉|片栗粉|でん粉|かたくり|ごま|胡麻|顆粒|スープの素|コンソメ|だしの素|中華だし/, 0.6],
  [/粉チーズ|パルメザン/, 0.4],
  [/パン粉/, 0.2],
  [/牛乳|生クリーム|クリーム|ヨーグルト/, 1.05],
  [/ケチャップ|ぽん酢|ポン酢|めんつゆ/, 1.1],
];

/** 1単位あたり重量（g、廃棄部込みの目安） */
const PIECE: [RegExp, Partial<Record<string, number>>][] = [
  [/ミニトマト|プチトマト/, { 個: 15 }],
  [/卵|たまご|玉子|鶏卵/, { 個: 60 }],
  [/玉ねぎ|たまねぎ|玉葱/, { 個: 200 }],
  [/じゃがいも|ジャガイモ|じゃが芋|馬鈴薯/, { 個: 150 }],
  [/さつまいも|さつま芋/, { 本: 250 }],
  [/里芋|さといも/, { 個: 50 }],
  [/にんじん|人参/, { 本: 150 }],
  [/トマト/, { 個: 150 }],
  [/キャベツ/, { 個: 1200, 枚: 50 }],
  [/白菜|はくさい/, { 個: 2000, 枚: 100 }],
  [/レタス/, { 個: 300, 枚: 30 }],
  [/小ねぎ|万能ねぎ|青ねぎ/, { 本: 5, 束: 100 }],
  [/ねぎ|ネギ/, { 本: 100 }],
  [/きゅうり|胡瓜/, { 本: 100 }],
  [/なす|茄子/, { 本: 80 }],
  [/ピーマン/, { 個: 35 }],
  [/にんにく|ニンニク|大蒜/, { 片: 6, 個: 60 }],
  [/しょうが|生姜/, { 片: 15 }],
  [/大根|だいこん/, { 本: 1000, cm: 30 }],
  [/ブロッコリー/, { 株: 250, 個: 250 }],
  [/ほうれん|小松菜|こまつな|春菊/, { 束: 250, 株: 30 }],
  [/もやし/, { 袋: 200 }],
  [/しめじ/, { パック: 100, 株: 100 }],
  [/えのき/, { 袋: 100, 株: 100 }],
  [/しいたけ|椎茸/, { 個: 15, 枚: 15 }],
  [/絹|豆腐/, { 丁: 300 }],
  [/油揚げ/, { 枚: 20 }],
  [/厚揚げ|生揚げ/, { 枚: 150 }],
  [/納豆/, { パック: 45 }],
  [/食パン/, { 枚: 60 }],
  [/ごはん|ご飯|めし|ライス/, { 杯: 150, 膳: 150 }],
  [/ささみ/, { 本: 50 }],
  [/鶏もも|鶏むね|鶏胸|もも肉|むね肉/, { 枚: 250 }],
  [/鮭|さけ|サーモン|さば|鯖|ぶり|鰤|たら|鱈|切り身/, { 切れ: 80 }],
  [/ベーコン/, { 枚: 18 }],
  [/ハム/, { 枚: 10 }],
  [/ウインナー|ウィンナー|ソーセージ/, { 本: 20 }],
  [/チーズ/, { 枚: 18 }],
  [/かぼちゃ|南瓜/, { 個: 1200 }],
  [/りんご/, { 個: 300 }],
  [/バナナ/, { 本: 150 }],
  [/レモン/, { 個: 100 }],
  [/みかん/, { 個: 100 }],
  [/アボカド/, { 個: 200 }],
  [/うどん/, { 玉: 230 }],
  [/そば/, { 玉: 170 }],
  [/中華麺|ラーメン/, { 玉: 120 }],
  [/豚|牛/, { 枚: 20 }],
  [/ごぼう/, { 本: 180 }],
  [/れんこん/, { 節: 200 }],
];

export type GramSource = 'exact' | 'dict' | 'default' | 'manual' | 'unknown';

export interface GramResult {
  grams: number | null;
  source: GramSource;
  note?: string;
}

function keyText(ing: Ingredient, food?: Food | null): string {
  return `${ing.displayName} ${food?.name ?? ''}`;
}

/** 分量 → グラム換算 */
export function toGrams(ing: Ingredient, food?: Food | null): GramResult {
  if (ing.gramsOverride != null && ing.gramsOverride >= 0) return { grams: ing.gramsOverride, source: 'manual' };
  const unit = ing.unit;
  if (unit in PINCH_UNITS) {
    const n = parseAmount(ing.amountText) ?? 1;
    return { grams: PINCH_UNITS[unit] * n, source: 'dict', note: `${unit}=${PINCH_UNITS[unit]}g` };
  }
  if (VAGUE_UNITS.includes(unit)) return { grams: null, source: 'unknown', note: '適量はgで入力してください' };
  const n = parseAmount(ing.amountText);
  if (n == null) return { grams: null, source: 'unknown', note: '分量を数値で入力してください' };
  if (unit in WEIGHT_UNITS) return { grams: n * WEIGHT_UNITS[unit], source: 'exact' };
  const text = keyText(ing, food);
  if (unit === '合' && /米|こめ/.test(text)) return { grams: n * 150, source: 'dict', note: '1合=150g' };
  if (unit in VOLUME_UNITS) {
    const ml = n * VOLUME_UNITS[unit];
    const hit = DENSITY.find(([re]) => re.test(text));
    if (hit) return { grams: ml * hit[1], source: 'dict', note: `比重${hit[1]}` };
    return { grams: ml, source: 'default', note: '比重1.0で換算' };
  }
  for (const [re, table] of PIECE) {
    if (re.test(text) && table[unit] != null) {
      return { grams: n * table[unit]!, source: 'dict', note: `1${unit}=${table[unit]}g` };
    }
  }
  return { grams: null, source: 'unknown', note: `「${unit}」のg換算が不明です。gを入力してください` };
}

/** 廃棄部込みとして扱うか */
export function isGross(ing: Ingredient, food?: Food | null): boolean {
  if (ing.weightMode === 'gross') return true;
  if (ing.weightMode === 'net') return false;
  if (!food || food.refuse <= 0) return false;
  if (ing.unit in VOLUME_UNITS) return false;
  return true;
}
