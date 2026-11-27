import type { RecipeCalc } from './calc';
import { METHOD_LABEL } from './methods';
import type { Category, Recipe } from './types';

const GROUP_TAG: Record<string, string> = {
  '01': '穀類', '02': 'いも', '04': '大豆・豆', '05': 'ナッツ・種実', '06': '野菜', '07': '果物', '08': 'きのこ',
  '09': '海藻', '10': '魚介', '11': '肉', '12': '卵', '13': '乳製品',
};
const TITLE_WORDS = [
  '和風', '洋風', '中華', '韓国', 'エスニック', 'イタリアン', '丼', 'カレー', 'パスタ', 'サラダ', 'スープ', '味噌汁', 'みそ汁',
  '煮物', '炒め物', '焼き魚', '揚げ物', '和え物', 'おひたし', '漬物', '鍋', 'グラタン', 'ハンバーグ', '餃子', 'お弁当', '作り置き',
  '時短', 'レンジ', 'デザート', 'おやつ', '照り焼き', '甘辛', '生姜焼き', '南蛮', 'マリネ', 'ナムル', 'きんぴら',
];
const MEAT_KIND: [RegExp, string][] = [[/にわとり/, '鶏肉'], [/ぶた/, '豚肉'], [/うし/, '牛肉'], [/ひき肉/, 'ひき肉']];

/** 自動タグ付け: 主要食材・食品群・調理法・カテゴリ・タイトル語・栄養特徴 */
export function autoTags(recipe: Pick<Recipe, 'title' | 'category' | 'ingredients' | 'servings'>, calc: RecipeCalc): string[] {
  const tags = new Set<string>();
  tags.add(recipe.category);
  for (const w of TITLE_WORDS) if (recipe.title.includes(w)) tags.add(w === 'みそ汁' ? '味噌汁' : w);
  const items = calc.items
    .filter((it) => it.role === 'normal' && it.food && (it.edible ?? 0) > 0)
    .filter((it) => !['14', '17', '03', '16'].includes(it.food!.grp) && it.food!.code !== '00000');
  const byWeight = [...items].sort((a, b) => (b.edible ?? 0) - (a.edible ?? 0));
  for (const it of byWeight.slice(0, 3)) {
    const ing = recipe.ingredients.find((g) => g.id === it.id);
    const name = ing?.displayName.replace(/[（(].*?[)）]/g, '').trim();
    if (name) tags.add(name);
    for (const [re, t] of MEAT_KIND) if (re.test(it.food!.name)) tags.add(t);
  }
  for (const it of items) {
    const g = GROUP_TAG[it.food!.grp];
    if (g) tags.add(g);
  }
  for (const it of calc.items) if (it.method && it.method !== 'raw' && it.role === 'normal') tags.add(METHOD_LABEL[it.method]);
  const p = calc.perServing;
  const kcal = p.ENERC_KCAL ?? 0;
  if ((p.PROT_ ?? 0) >= 20) tags.add('高たんぱく');
  if (kcal > 0 && kcal <= 300 && recipe.category === '主菜') tags.add('低カロリー');
  if (kcal > 0 && kcal <= 100 && (recipe.category === '副菜' || recipe.category === '汁物')) tags.add('低カロリー');
  if ((p.NACL_EQ ?? 0) > 0 && (p.NACL_EQ ?? 0) <= 1.5 && recipe.category !== 'デザート') tags.add('減塩');
  if ((p.FIB_ ?? 0) >= 4) tags.add('食物繊維たっぷり');
  if ((p.CA ?? 0) >= 200) tags.add('カルシウム豊富');
  if ((p.FE ?? 0) >= 2.5) tags.add('鉄分豊富');
  const veg = items.filter((it) => ['06', '08', '09'].includes(it.food!.grp)).reduce((s, it) => s + (it.edible ?? 0), 0);
  if (veg / Math.max(1, recipe.servings) >= 120) tags.add('野菜たっぷり');
  return [...tags].filter(Boolean);
}

/** カテゴリ推定 */
export function guessCategory(title: string, calc: RecipeCalc | null, servings = 1): Category {
  if (/汁|スープ|ポタージュ|ミネストローネ/.test(title)) return '汁物';
  if (/ごはん|ご飯|丼|パン|麺|パスタ|うどん|そば|ラーメン|チャーハン|炒飯|ピラフ|リゾット|おにぎり|寿司|雑炊|焼きそば|カレーライス|オムライス|トースト/.test(title)) return '主食';
  if (/ケーキ|プリン|ゼリー|クッキー|デザート|アイス|ヨーグルト|フルーツ|大福|団子|おやつ/.test(title)) return 'デザート';
  if (!calc) return 'その他';
  const items = calc.items.filter((it) => it.role === 'normal' && it.food && (it.edible ?? 0) > 0);
  const w = (grps: string[]) =>
    items.filter((it) => grps.includes(it.food!.grp)).reduce((s, it) => s + (it.edible ?? 0), 0) / Math.max(1, servings);
  const protein = w(['10', '11', '12']) + w(['04']) * 0.5;
  const staple = w(['01']);
  const veg = w(['06', '08', '09', '02']);
  if (staple > protein && staple > veg) return '主食';
  if (protein >= 50 && protein >= veg * 0.5) return '主菜';
  if (veg > 0) return '副菜';
  if (w(['07']) > 0) return 'デザート';
  return 'その他';
}
