import { norm } from './text';
import type { Food, Ingredient, MethodKey, Step } from './types';

export const METHOD_LABEL: Record<MethodKey, string> = {
  raw: '生', boil: 'ゆで', simmer: '煮る', grill: '焼き', stirfry: '炒め', steam: '蒸し', microwave: 'レンジ',
  deepfry: '揚げ', karaage: '唐揚げ', tempura: '天ぷら', furai: 'フライ', sufry: '素揚げ', rice: '炊飯',
};

/** 調理法 → 成分表バリアントの名前トークン（優先順） */
export const VARIANT_TOKENS: Record<MethodKey, string[]> = {
  raw: ['生', '乾', ''],
  boil: ['ゆで', '水煮'],
  simmer: ['水煮', 'ゆで'],
  grill: ['焼き', 'ソテー'],
  stirfry: ['油いため', 'ソテー'],
  steam: ['蒸し'],
  microwave: ['電子レンジ調理', '蒸し'],
  deepfry: ['揚げ', '素揚げ', 'から揚げ'],
  karaage: ['から揚げ', '揚げ'],
  tempura: ['天ぷら', '揚げ'],
  furai: ['フライ', '揚げ'],
  sufry: ['素揚げ', '揚げ'],
  rice: ['めし', '炊き'],
};

/** 揚げ物で成分表に揚げデータが無いときの吸油率（生の可食部重量に対する比） */
export const OIL_ABSORPTION: Partial<Record<MethodKey, number>> = {
  sufry: 0.05, deepfry: 0.06, karaage: 0.06, tempura: 0.15, furai: 0.15,
};
/** 炒め物の吸油率（成分表「油いため」は生の重量の約5%の植物油を使用） */
export const STIRFRY_OIL_RATE = 0.05;

export const FRY_METHODS: MethodKey[] = ['deepfry', 'karaage', 'tempura', 'furai', 'sufry'];
const RAW_TOKENS = ['生', '乾', ''];

/** 手順文の動詞パターン（上ほど具体的） */
const VERBS: [MethodKey, RegExp][] = [
  ['tempura', /天ぷら|天麩羅|てんぷら|かき揚げ/],
  ['furai', /フライ(?!パン)|パン粉.{0,12}揚げ/],
  ['karaage', /唐揚げ|から揚げ|からあげ|竜田揚げ|たつた揚げ/],
  ['sufry', /素揚げ/],
  ['deepfry', /(?<![油厚生])揚げ(?!油)|揚がる|揚がっ|揚げる/],
  ['stirfry', /炒め|いため|炒る|ソテー/],
  ['microwave', /レンジ/],
  ['steam', /蒸(?!らす|らし)|むす/],
  ['boil', /茹で|ゆで(?!卵|たまご)|ゆがく|湯通し|下ゆで/],
  ['simmer', /煮(?!汁|干し|立った煮汁)|にる|にこむ/],
  ['grill', /焼(?!酎|き色を)|グリル|トースター|あぶる|炙/],
  ['rice', /炊(?!飯器に入れたまま)|たく|炊飯/],
];

export function detectVerbs(text: string): MethodKey[] {
  const out: MethodKey[] = [];
  for (const [m, re] of VERBS) if (re.test(text)) out.push(m);
  // 「揚げ」系の重複は具体的なものを優先
  if (out.some((m) => m !== 'deepfry' && FRY_METHODS.includes(m))) return out.filter((m) => m !== 'deepfry');
  return out;
}

/** 食材の言及判定に使う語 */
export function mentionTerms(ing: Ingredient, food?: Food | null): string[] {
  const terms = new Set<string>();
  const dn = ing.displayName.trim();
  if (dn) {
    terms.add(norm(dn));
    const core = dn.replace(/[（(].*?[)）]/g, '').replace(/(肉|の.*|切り身)$/, '');
    if (core.length >= 2) terms.add(norm(core));
  }
  if (food) {
    // 成分表名の主要語（括弧類・調理法語を除く2文字以上）
    for (const t of food.base.split(/[\s　]+/)) {
      const c = t.replace(/[［］（）＜＞]/g, '');
      if (c.length >= 2 && !/類$|^(生|乾|根|葉|果実|皮つき|皮なし|通年平均)$/.test(c)) terms.add(norm(c));
    }
  }
  return [...terms].filter((t) => t.length >= 1);
}

/**
 * 手順文から各食材の調理法を判定する。
 * 文（。改行）単位で「食材の言及」と「調理動詞」の共起を取る。動詞のある文で食材の言及が無ければ、
 * 直前の文で言及された食材に適用する（「それを炒める」等）。後の工程ほど優先。
 */
export function detectMethods(ings: { ing: Ingredient; food?: Food | null }[], steps: Step[]): (MethodKey | null)[] {
  const result: (MethodKey | null)[] = ings.map(() => null);
  const terms = ings.map(({ ing, food }) => mentionTerms(ing, food));
  const minor = ings.map(({ ing, food }) => isMinor(ing, food));
  // 直前に言及された主材料（手順をまたいで引き継ぐ）
  let prev: number[] = [];
  for (const step of steps) {
    const sentences = step.text.split(/[。\n！!]/).map((s) => s.trim()).filter(Boolean);
    for (const s of sentences) {
      const ns = norm(s);
      // 「揚げ油」「油揚げ」の語は動詞判定前に除去
      const mentioned = terms
        .map((ts, i) => (ts.some((t) => t && ns.includes(t)) ? i : -1))
        .filter((i) => i >= 0);
      const verbs = detectVerbs(s.replace(/揚げ油|油揚げ|厚揚げ|生揚げ/g, ''));
      // 調味料・油・衣（粉類）だけの言及なら、直前の主材料にも適用（「片栗粉をまぶして揚げる」）
      const main = mentioned.filter((i) => !minor[i]);
      const targets = main.length ? mentioned : [...new Set([...mentioned, ...prev])];
      if (verbs.length && targets.length) {
        // 文中で最後に現れる動詞を優先（「茹でてから炒める」→炒め）
        const last = verbs
          .map((m) => ({ m, pos: lastIndex(s, m) }))
          .sort((a, b) => b.pos - a.pos)[0].m;
        // 調味料・油・粉類には調理法を付けない（生の値で計算）
        for (const i of targets) if (!minor[i]) result[i] = last;
      }
      if (main.length) prev = main;
    }
  }
  return result;
}

/** 調理法の主対象にならない食材（調味料・油・砂糖・衣の粉類） */
function isMinor(ing: Ingredient, food?: Food | null): boolean {
  if (food && ['14', '17', '03'].includes(food.grp)) return true;
  return /粉|揚げ油|調味料|水$/.test(ing.displayName);
}

function lastIndex(s: string, m: MethodKey): number {
  const re = VERBS.find(([k]) => k === m)![1];
  let pos = -1;
  const g = new RegExp(re.source, 'g');
  let mm: RegExpExecArray | null;
  while ((mm = g.exec(s))) pos = mm.index;
  return pos;
}

export function isRawFood(f: Food): boolean {
  return RAW_TOKENS.includes(f.method);
}

/** 調理法に対応する成分表のバリアントを探す（無ければ null） */
export function findVariant(food: Food, method: MethodKey, byBase: Map<string, Food[]>): Food | null {
  if (method === 'raw') return food;
  const siblings = byBase.get(food.base) ?? [];
  for (const tok of VARIANT_TOKENS[method]) {
    const hit = siblings.find((f) => f.method === tok);
    if (hit) return hit;
  }
  return null;
}
