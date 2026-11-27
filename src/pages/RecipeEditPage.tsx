import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../app/context';
import { calcRecipe, type IngredientCalc } from '../core/calc';
import { shortFoodName } from '../core/foodSearch';
import { METHOD_LABEL } from '../core/methods';
import { KEY_NUTRIENTS, fmt, toKey } from '../core/nutrients';
import { uid } from '../core/text';
import type { Category, Food, Ingredient, IngredientRole, Meal, MethodKey, Recipe } from '../core/types';
import { ALL_UNITS } from '../core/units';
import { addMenuItem, deleteImage, finalizeRecipe, getRecipe, imageUrl, newRecipe, putImage, saveRecipe } from '../db/repo';
import { toWebp } from '../lib/image';
import { Button, Dialog, Icon, IconButton, LoadingIndicator, Menu, Switch, TopBar, useSnackbar } from '../ui';

const CATEGORIES: Category[] = ['主食', '主菜', '副菜', '汁物', 'デザート', 'その他'];
const MAX_STEPS = 6;
const ROLE_LABEL: Record<Exclude<IngredientRole, 'auto'>, string> = {
  normal: '計算対象', frying_oil: '揚げ油(対象外)', boil_water: 'ゆで用(対象外)', excluded: '対象外',
};
const GROUP: Record<string, string> = {
  '00': '水', '01': '穀類', '02': 'いも・でん粉', '03': '砂糖・甘味', '04': '豆類', '05': '種実', '06': '野菜', '07': '果実', '08': 'きのこ',
  '09': '藻類', '10': '魚介', '11': '肉類', '12': '卵類', '13': '乳類', '14': '油脂', '15': '菓子', '16': 'し好飲料', '17': '調味料・香辛料', '18': '調理済み流通食品',
};

function emptyIng(): Ingredient {
  return { id: uid(), foodCode: null, displayName: '', amountText: '', unit: 'g', weightMode: 'auto', role: 'auto', method: 'auto' };
}

function imageIds(r: Recipe) {
  return [r.thumbImageId, ...r.steps.map((s) => s.imageId)].filter(Boolean) as string[];
}

export function ImagePicker({ id, onChange, label, small }: { id?: string | null; onChange: (id: string | null) => void; label: string; small?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const snack = useSnackbar();
  useEffect(() => {
    let alive = true;
    if (id) imageUrl(id).then((u) => alive && setUrl(u));
    else setUrl(null);
    return () => {
      alive = false;
    };
  }, [id]);
  return (
    <div className="thumb-ph" role="group" aria-label={label}>
      {url ? <img src={url} alt={label} /> : busy ? <LoadingIndicator label="画像を変換中" /> : (
        <button type="button" className="col" style={{ alignItems: 'center', border: 0, background: 'transparent', cursor: 'pointer', color: 'inherit', width: '100%', height: '100%', justifyContent: 'center' }} onClick={() => input.current?.click()}>
          <Icon name="add_photo_alternate" size={small ? 28 : 40} />
          <span className="label-m">{label}</span>
        </button>
      )}
      {url && (
        <div className="ov">
          <IconButton icon="sync" label="画像を変更" variant="tonal" size="xs" onClick={() => input.current?.click()} />
          <IconButton icon="delete" label="画像を削除" variant="tonal" size="xs" onClick={() => onChange(null)} />
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          try {
            const { blob, w, h } = await toWebp(f);
            const nid = await putImage(blob, w, h);
            onChange(nid);
            snack(`画像を ${w}×${h} ${blob.type === 'image/webp' ? 'WebP' : 'JPEG'}（${Math.round(blob.size / 1024)}KB）で保存しました`);
          } catch (err) {
            snack(err instanceof Error ? err.message : '画像を読み込めませんでした');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}

function FoodPicker({ initial, onPick, onClose }: { initial: string; onPick: (f: Food) => void; onClose: () => void }) {
  const { search } = useApp();
  const [q, setQ] = useState(initial);
  const results = useMemo(() => search.search(q, 40), [q, search]);
  return (
    <Dialog open onClose={onClose} title="成分表から食品を選択" icon="nutrition" wide>
      <div className="search-bar">
        <Icon name="search" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="例: 鶏もも、玉ねぎ、しょうゆ" aria-label="食品検索" />
        {q && <IconButton icon="close" label="クリア" onClick={() => setQ('')} />}
      </div>
      <p className="body-s muted">約2,500品目から検索します。生・乾燥の状態を選ぶと、手順に合わせて「ゆで」「焼き」等の値に自動で切り替わります。</p>
      <div className="col" style={{ gap: 2 }}>
        {results.map((f) => (
          <button key={f.code} className="list-item state" onClick={() => onPick(f)}>
            <div className="grow">
              <div className="body-m">{shortFoodName(f.name)}</div>
              <div className="body-s muted num">
                {f.code}・{GROUP[f.grp] ?? ''}・{fmt(f.v.ENERC_KCAL ?? 0, 0)}kcal/100g{f.refuse > 0 ? `・廃棄率${f.refuse}%` : ''}
              </div>
            </div>
            {f.method && <span className="chip small">{f.method}</span>}
          </button>
        ))}
        {q && results.length === 0 && <p className="empty-state body-m">該当する食品がありません。別の呼び方（ひらがな等）で検索してください。</p>}
      </div>
    </Dialog>
  );
}

function IngredientRow({
  ing, calc, onChange, onRemove, onMove, index, count,
}: { ing: Ingredient; calc?: IngredientCalc; onChange: (p: Partial<Ingredient>) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; index: number; count: number }) {
  const { foods, search } = useApp();
  const [picking, setPicking] = useState(false);
  const [menu, setMenu] = useState<{ el: HTMLElement; kind: 'method' | 'role' } | null>(null);
  const food = ing.foodCode ? foods.byCode.get(ing.foodCode) : null;
  const needsGrams = calc && calc.role === 'normal' && calc.food && calc.grams.grams == null;
  return (
    <div className="ing-row">
      <div className="field dense">
        <label htmlFor={`dn-${ing.id}`}>材料名</label>
        <input
          id={`dn-${ing.id}`}
          value={ing.displayName}
          placeholder="例: 鶏もも肉"
          onChange={(e) => onChange({ displayName: e.target.value })}
          onBlur={() => {
            if (!ing.foodCode && ing.displayName.trim()) {
              const g = search.guess(ing.displayName);
              if (g) onChange({ foodCode: g.code });
            }
          }}
        />
      </div>
      <div className="field dense food-pick">
        <label>成分表の食品</label>
        <button type="button" className={`food-pick-btn state ${food ? '' : 'unset'}`} onClick={() => setPicking(true)}>
          <Icon name={food ? 'nutrition' : 'search'} size={18} />
          <span className="t">{food ? shortFoodName(food.name) : '選択してください'}</span>
        </button>
      </div>
      <div className="field dense">
        <label htmlFor={`am-${ing.id}`}>分量</label>
        <input id={`am-${ing.id}`} value={ing.amountText} inputMode="decimal" placeholder="1/2" onChange={(e) => onChange({ amountText: e.target.value, gramsOverride: null })} />
      </div>
      <div className="field dense">
        <label htmlFor={`un-${ing.id}`}>単位</label>
        <select id={`un-${ing.id}`} value={ing.unit} onChange={(e) => onChange({ unit: e.target.value, gramsOverride: null })}>
          {ALL_UNITS.map((u) => <option key={u}>{u}</option>)}
        </select>
      </div>
      <div className="row" style={{ gap: 0 }}>
        <IconButton icon="arrow_upward" label="上へ" size="xs" disabled={index === 0} onClick={() => onMove(-1)} />
        <IconButton icon="arrow_downward" label="下へ" size="xs" disabled={index === count - 1} onClick={() => onMove(1)} />
        <IconButton icon="delete" label="材料を削除" size="xs" onClick={onRemove} />
      </div>
      {calc && calc.food && (
        <div className="meta-line">
          {calc.grams.grams != null && (
            <span className="label-m muted num">
              ≈{fmt(calc.grams.grams, 1)}g{calc.edible != null && calc.edible !== calc.grams.grams ? `（可食部${fmt(calc.edible, 1)}g）` : ''}
              {calc.intake != null && calc.variant && calc.variant !== calc.food ? ` → ${calc.methodLabel}後${fmt(calc.intake, 1)}g` : ''}
            </span>
          )}
          {needsGrams && (
            <span className="field dense" style={{ width: 120 }}>
              <input aria-label="グラム数" placeholder="g を入力" inputMode="decimal" onChange={(e) => onChange({ gramsOverride: e.target.value ? Number(e.target.value) : null })} />
            </span>
          )}
          {calc.role === 'normal' && calc.food && calc.food.refuse > 0 && (
            <button
              type="button"
              className={`chip small ${calc.gross ? 'selected' : ''}`}
              onClick={() => onChange({ weightMode: calc.gross ? 'net' : 'gross' })}
              title="分量が廃棄部（皮・骨など）を含む重量かどうか"
            >
              {calc.gross ? `廃棄部込み(${calc.food.refuse}%)` : '正味重量'}
            </button>
          )}
          {calc.role === 'normal' && (calc.method || calc.methodLabel) && (
            <button type="button" className={`chip small ${ing.method === 'auto' ? 'auto' : 'selected'}`} onClick={(e) => setMenu({ el: e.currentTarget, kind: 'method' })}>
              <Icon name="skillet" size={14} />
              {calc.methodLabel || '生'}
              {ing.method === 'auto' && calc.methodAuto && '（自動）'}
            </button>
          )}
          <button type="button" className={`chip small ${ing.role === 'auto' ? '' : 'selected'}`} onClick={(e) => setMenu({ el: e.currentTarget, kind: 'role' })}>
            {ROLE_LABEL[calc.role]}
            {ing.role === 'auto' ? '（自動）' : ''}
          </button>
          {calc.notes.map((n) => <span key={n} className="body-s muted">・{n}</span>)}
          {calc.warnings.map((n) => <span key={n} className="body-s ng-text">・{n}</span>)}
        </div>
      )}
      {picking && (
        <FoodPicker
          initial={ing.displayName}
          onClose={() => setPicking(false)}
          onPick={(f) => {
            onChange({ foodCode: f.code, displayName: ing.displayName || shortFoodName(f.name).split(' ').slice(-2).join('') });
            setPicking(false);
          }}
        />
      )}
      <Menu
        anchor={menu?.el ?? null}
        onClose={() => setMenu(null)}
        items={
          menu?.kind === 'method'
            ? [
                { label: '自動（手順から判定）', icon: 'auto_awesome', checked: ing.method === 'auto', onClick: () => onChange({ method: 'auto' }) },
                ...(Object.keys(METHOD_LABEL) as MethodKey[]).map((m) => ({ label: METHOD_LABEL[m], checked: ing.method === m, onClick: () => onChange({ method: m }) })),
              ]
            : [
                { label: '自動', icon: 'auto_awesome', checked: ing.role === 'auto', onClick: () => onChange({ role: 'auto' }) },
                ...(Object.keys(ROLE_LABEL) as Exclude<IngredientRole, 'auto'>[]).map((r) => ({ label: ROLE_LABEL[r], checked: ing.role === r, onClick: () => onChange({ role: r }) })),
              ]
        }
      />
    </div>
  );
}

export function NutritionPanel({ recipe, calcTotalWarnings }: { recipe: Recipe; calcTotalWarnings: string[] }) {
  const { targets } = useApp();
  const n = toKey(recipe.nutrition);
  return (
    <div className="section">
      <h2 className="title-m emph"><Icon name="monitoring" />1人分の栄養</h2>
      <div className="kpi">
        <div className="label-m muted">エネルギー</div>
        <div className="v">{fmt(n.energy, 0)} <span className="label-m">kcal</span></div>
        <div className="linear-progress mt-8"><i style={{ width: `${Math.min(100, (n.energy / targets.energy) * 100)}%` }} /></div>
        <div className="label-s muted mt-8">1日の目標 {fmt(targets.energy, 0)}kcal の {fmt((n.energy / targets.energy) * 100, 0)}%</div>
      </div>
      <table className="nut-table body-m">
        <tbody>
          {KEY_NUTRIENTS.slice(1).map((d) => (
            <tr key={d.key}>
              <th>{d.label}</th>
              <td className="v">{fmt(n[d.key], d.digits)} {d.unit}</td>
              <td className="v muted body-s">{fmt((n[d.key] / targets[d.key]) * 100, 0)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      {calcTotalWarnings.length > 0 && (
        <div className="body-s ng-text">
          <Icon name="warning" size={16} /> 計算に含まれていない材料があります
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{calcTotalWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

export default function RecipeEditPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { foods } = useApp();
  const snack = useSnackbar();
  const [draft, setDraft] = useState<Recipe | null>(null);
  const [origImages, setOrigImages] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const dirty = useRef(false);

  useEffect(() => {
    (async () => {
      if (id) {
        const r = await getRecipe(id);
        if (!r) {
          snack('レシピが見つかりません');
          navigate('/recipes');
          return;
        }
        setDraft(r);
        setOrigImages(imageIds(r));
      } else {
        const r = newRecipe(sp.get('title') ?? '');
        r.ingredients = [emptyIng(), emptyIng(), emptyIng()];
        setDraft(r);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const preview = useMemo(() => (draft ? finalizeRecipe(draft, foods) : null), [draft, foods]);
  const calc = useMemo(() => (preview ? calcRecipe(preview, foods) : null), [preview, foods]);
  if (!draft || !preview || !calc) return <div className="splash"><LoadingIndicator /></div>;

  const set = (p: Partial<Recipe>) => {
    dirty.current = true;
    setDraft((d) => (d ? { ...d, ...p } : d));
  };
  const setIng = (i: number, p: Partial<Ingredient>) => set({ ingredients: draft.ingredients.map((g, k) => (k === i ? { ...g, ...p } : g)) });
  const moveIng = (i: number, d: -1 | 1) => {
    const arr = [...draft.ingredients];
    [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
    set({ ingredients: arr });
  };
  const setStep = (i: number, p: Partial<Recipe['steps'][number]>) => set({ steps: draft.steps.map((s, k) => (k === i ? { ...s, ...p } : s)) });
  const ret = sp.get('return');

  const leave = async () => {
    // 未保存の新規画像を削除
    const keep = new Set(origImages);
    for (const im of imageIds(draft)) if (!keep.has(im)) await deleteImage(im);
    navigate(ret ?? (id ? `/recipes/${id}` : '/recipes'));
  };

  const save = async () => {
    if (!draft.title.trim()) {
      snack('レシピタイトルを入力してください');
      return;
    }
    setSaving(true);
    try {
      const clean: Recipe = {
        ...draft,
        title: draft.title.trim(),
        ingredients: draft.ingredients.filter((g) => g.displayName.trim() || g.foodCode),
        steps: draft.steps.filter((s) => s.text.trim() || s.imageId),
      };
      if (clean.steps.length === 0) clean.steps = [{ text: '' }];
      const saved = await saveRecipe(clean, foods);
      const now = new Set(imageIds(saved));
      for (const im of origImages) if (!now.has(im)) await deleteImage(im);
      dirty.current = false;
      if (ret) {
        const u = new URL(ret, location.origin);
        const d = u.searchParams.get('d');
        const meal = u.searchParams.get('meal');
        if (!id && d && meal != null) {
          await addMenuItem(d, Number(meal) as Meal, saved.id);
          u.searchParams.delete('d');
          u.searchParams.delete('meal');
          snack(`「${saved.title}」を保存し、献立に追加しました`);
          navigate(u.pathname + u.search);
          return;
        }
        snack(`「${saved.title}」を保存しました`);
        navigate(ret);
      } else {
        snack(`「${saved.title}」を保存しました`);
        navigate(`/recipes/${saved.id}`, { replace: true });
      }
    } finally {
      setSaving(false);
    }
  };

  const addTag = () => {
    const t = tagInput.trim().replace(/^#/, '');
    if (t && !draft.manualTags.includes(t)) set({ manualTags: [...draft.manualTags, t] });
    setTagInput('');
  };

  return (
    <>
      <TopBar
        title={id ? 'レシピを編集' : 'レシピを登録'}
        leading={<IconButton icon="close" label="閉じる" onClick={() => (dirty.current ? setConfirmLeave(true) : leave())} />}
        actions={<Button variant="filled" icon="save" onClick={save} disabled={saving}>保存</Button>}
      />
      <div className="page editor">
        <div className="col gap-16">
          <div className="section">
            <ImagePicker id={draft.thumbImageId} label="サムネイル画像（任意）" onChange={(v) => set({ thumbImageId: v })} />
            <div className="field">
              <label htmlFor="title">レシピタイトル</label>
              <input id="title" value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="例: 鶏の唐揚げ" style={{ fontSize: 20 }} />
            </div>
            <div className="row wrap gap-16">
              <div className="field" style={{ width: 140 }}>
                <label htmlFor="servings">何人分</label>
                <div className="row" style={{ gap: 4 }}>
                  <IconButton icon="remove" label="減らす" variant="outlined" size="xs" onClick={() => set({ servings: Math.max(1, draft.servings - 1) })} />
                  <input id="servings" type="number" min={1} value={draft.servings} style={{ textAlign: 'center', minHeight: 40, padding: 6 }} onChange={(e) => set({ servings: Math.max(1, Number(e.target.value) || 1) })} />
                  <IconButton icon="add" label="増やす" variant="outlined" size="xs" onClick={() => set({ servings: draft.servings + 1 })} />
                </div>
              </div>
              <div className="field" style={{ width: 180 }}>
                <label htmlFor="cat">カテゴリ{draft.categoryAuto ? `（自動: ${preview.category}）` : ''}</label>
                <select
                  id="cat"
                  value={draft.categoryAuto ? '' : draft.category}
                  onChange={(e) => (e.target.value ? set({ category: e.target.value as Category, categoryAuto: false }) : set({ categoryAuto: true }))}
                >
                  <option value="">自動判定</option>
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div className="col" style={{ gap: 2 }}>
                <Switch
                  checked={preview.eatBroth}
                  onChange={(v) => set({ eatBroth: v, eatBrothAuto: false })}
                  label={<span className="body-m">煮汁ごと食べる{draft.eatBrothAuto ? '（自動）' : ''}</span>}
                />
                <span className="body-s muted">味噌汁・スープ等。ONだと「ゆで・煮る」を生の値で計算します</span>
                {!draft.eatBrothAuto && <Button variant="text" size="xs" onClick={() => set({ eatBrothAuto: true })}>自動判定に戻す</Button>}
              </div>
            </div>
          </div>

          <div className="section">
            <h2 className="title-m emph"><Icon name="grocery" />材料（{draft.servings}人分）</h2>
            <p className="body-s muted" style={{ margin: 0 }}>
              材料名を入力すると成分表の食品を自動で推定します。違う場合は「成分表の食品」をタップして選び直してください。
            </p>
            {draft.ingredients.map((g, i) => (
              <IngredientRow
                key={g.id}
                ing={g}
                index={i}
                count={draft.ingredients.length}
                calc={calc.items[i]}
                onChange={(p) => setIng(i, p)}
                onRemove={() => set({ ingredients: draft.ingredients.filter((_, k) => k !== i) })}
                onMove={(d) => moveIng(i, d)}
              />
            ))}
            <Button variant="tonal" icon="add" onClick={() => set({ ingredients: [...draft.ingredients, emptyIng()] })}>材料を追加</Button>
          </div>

          <div className="section">
            <h2 className="title-m emph"><Icon name="format_list_numbered" />作り方（最大{MAX_STEPS}手順）</h2>
            {draft.steps.map((s, i) => (
              <div className="step-row" key={i}>
                <div className="col" style={{ alignItems: 'center' }}>
                  <div className="step-num">{i + 1}</div>
                  <IconButton icon="delete" label={`手順${i + 1}を削除`} size="xs" disabled={draft.steps.length <= 1} onClick={() => set({ steps: draft.steps.filter((_, k) => k !== i) })} />
                </div>
                <div className="field">
                  <textarea
                    aria-label={`手順${i + 1}`}
                    value={s.text}
                    placeholder={i === 0 ? '例: 鶏もも肉を一口大に切り、醤油・酒・生姜で下味をつける。' : ''}
                    onChange={(e) => setStep(i, { text: e.target.value })}
                  />
                </div>
                <ImagePicker small id={s.imageId} label="写真" onChange={(v) => setStep(i, { imageId: v })} />
              </div>
            ))}
            <Button variant="tonal" icon="add" disabled={draft.steps.length >= MAX_STEPS} onClick={() => set({ steps: [...draft.steps, { text: '' }] })}>
              手順を追加（{draft.steps.length}/{MAX_STEPS}）
            </Button>
          </div>

          <div className="section">
            <h2 className="title-m emph"><Icon name="sell" />タグ</h2>
            <div className="chip-row">
              {preview.autoTags.map((t) => (
                <span key={t} className="chip auto input">
                  <Icon name="auto_awesome" />
                  <span className="ellipsis">{t}</span>
                  <button type="button" className="x" aria-label={`自動タグ「${t}」を外す`} onClick={() => set({ suppressedTags: [...draft.suppressedTags, t] })}>
                    <Icon name="close" size={16} />
                  </button>
                </span>
              ))}
              {draft.manualTags.map((t) => (
                <span key={t} className="chip selected input">
                  <span className="ellipsis">{t}</span>
                  <button type="button" className="x" aria-label={`タグ「${t}」を削除`} onClick={() => set({ manualTags: draft.manualTags.filter((x) => x !== t) })}>
                    <Icon name="close" size={16} />
                  </button>
                </span>
              ))}
            </div>
            <div className="row">
              <div className="field dense grow">
                <input
                  aria-label="タグを追加"
                  placeholder="タグを追加（Enter）"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                />
              </div>
              <Button variant="tonal" icon="add" onClick={addTag}>追加</Button>
            </div>
            {draft.suppressedTags.length > 0 && (
              <Button variant="text" size="xs" onClick={() => set({ suppressedTags: [] })}>外した自動タグを戻す（{draft.suppressedTags.length}）</Button>
            )}
          </div>
        </div>
        <div className="side col gap-16">
          <NutritionPanel recipe={preview} calcTotalWarnings={calc.warnings} />
          <Button variant="filled" size="md" icon="save" onClick={save} disabled={saving}>保存する</Button>
        </div>
      </div>
      <Dialog
        open={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        title="編集内容を破棄しますか？"
        icon="warning"
        footer={
          <>
            <Button variant="text" onClick={() => setConfirmLeave(false)}>編集を続ける</Button>
            <Button variant="danger" onClick={leave}>破棄する</Button>
          </>
        }
      >
        <p className="body-m">保存していない変更は失われます。</p>
      </Dialog>
    </>
  );
}
